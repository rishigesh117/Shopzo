import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback, useRef } from 'react';
import {
  Product,
  Category,
  Customer,
  Bill,
  BillItem,
  Payment,
  Staff,
  SyncOperation,
  StockMovement,
  ReturnRecord,
  Supplier,
  PurchaseBill,
  PurchaseItem,
  SupplierPayment,
  Expense
} from '../types';
import { api } from '../api/client';
import { useAuth } from './AuthContext';
import { uuid, generateBillNumber, getUnitConversionFactor } from '../utils/format';

import { DEFAULT_CATEGORIES } from '../components/ProductModal';

interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
}

interface AppContextType {
  products: Product[];
  categories: Category[];
  customers: Customer[];
  bills: Bill[];
  payments: Payment[];
  stockMovements: StockMovement[];
  returns: ReturnRecord[];
  suppliers: Supplier[];
  purchaseBills: PurchaseBill[];
  supplierPayments: SupplierPayment[];
  expenses: Expense[];
  staffList: Staff[];
  isLoading: boolean;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  toasts: Toast[];
  showToast: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  refreshData: () => Promise<void>;
  syncData: () => Promise<void>;
  createProduct: (productData: Omit<Product, 'id' | 'shopId' | 'createdAt' | 'updatedAt'>) => Promise<Product>;
  updateProduct: (id: string, productData: Partial<Product>) => Promise<Product>;
  deleteProduct: (id: string) => Promise<void>;
  updateStock: (productId: string, type: 'RESTOCK' | 'ADJUSTMENT' | 'SALE' | 'RETURN', quantity: number, reason?: string) => Promise<void>;
  createCustomer: (name: string, mobileNumber: string, address?: string) => Promise<Customer>;
  createBill: (
    customerInfo: { id?: string; name: string; mobileNumber: string },
    items: {
      product: Product;
      quantity: number;
      unitPricePaise?: number;
      subtotalPaise?: number;
      tierName?: string;
      unit?: string;
      stockDeductionQty?: number;
    }[],
    paymentInfo: {
      method: 'CASH' | 'UPI' | 'CARD' | 'CREDIT' | 'SPLIT';
      paidAmountPaise: number;
      receivedAmountPaise?: number;
      changeReturnedPaise?: number;
      discountPaise?: number;
      roundOffPaise?: number;
      splitPayments?: { method: 'CASH' | 'UPI' | 'CARD'; amountPaise: number }[];
    }
  ) => Promise<Bill>;
  updateBill: (
    billId: string,
    customerInfo: { id?: string; name: string; mobileNumber: string },
    items: {
      product: Product;
      quantity: number;
      unitPricePaise?: number;
      subtotalPaise?: number;
      unit?: string;
      stockDeductionQty?: number;
    }[],
    paymentInfo: {
      method: 'CASH' | 'UPI' | 'CARD' | 'CREDIT' | 'SPLIT';
      paidAmountPaise: number;
      discountPaise?: number;
      roundOffPaise?: number;
    }
  ) => Promise<Bill>;
  deleteBill: (billId: string) => Promise<void>;
  processReturn: (params: {
    billId: string;
    billItemId: string;
    quantityToReturn: number;
    stockRestored: boolean;
    reason?: string;
  }) => Promise<ReturnRecord>;
  recordCustomerPayment: (customerId: string, amountPaise: number, paymentMethod: 'CASH' | 'UPI' | 'CARD') => Promise<void>;
  recordBillPayment: (billId: string, amountPaise: number, paymentMethod: 'CASH' | 'UPI' | 'CARD') => Promise<void>;
  createSupplier: (name: string, mobileNumber: string, address?: string) => Promise<Supplier>;
  updateSupplier: (id: string, data: { name: string; mobileNumber: string; address?: string }) => Promise<Supplier>;
  deleteSupplier: (id: string) => Promise<void>;
  createPurchaseBill: (params: {
    supplierId: string;
    items: { product: Product; quantity: number; buyingPricePaise: number }[];
    paidAmountPaise: number;
    paymentMethod: 'CASH' | 'UPI' | 'CARD' | 'CREDIT';
    notes?: string;
  }) => Promise<PurchaseBill>;
  updatePurchaseBill: (
    purchaseId: string,
    params: {
      supplierId: string;
      items: { product: Product; quantity: number; buyingPricePaise: number }[];
      paidAmountPaise: number;
      paymentMethod: 'CASH' | 'UPI' | 'CARD' | 'CREDIT';
      notes?: string;
    }
  ) => Promise<PurchaseBill>;
  deletePurchaseBill: (purchaseId: string) => Promise<void>;
  recordSupplierPayment: (params: {
    supplierId: string;
    purchaseBillId?: string;
    amountPaise: number;
    paymentMethod: 'CASH' | 'UPI' | 'CARD';
    notes?: string;
  }) => Promise<void>;
  createExpense: (params: {
    category: string;
    title: string;
    amountPaise: number;
    paymentMethod: 'CASH' | 'UPI' | 'CARD';
    notes?: string;
  }) => Promise<Expense>;
  deleteExpense: (id: string) => Promise<void>;
  addStaff: (name: string, mobileNumber: string, password: string, permissions: string[]) => Promise<void>;
  addStaffMember: (data: { name: string; mobileNumber: string; password: string; permissions: string[] }) => Promise<void>;
  deleteStaff: (staffId: string) => Promise<void>;
  removeStaffMember: (staffId: string) => Promise<void>;
  updateStaffRolePermissions: (staffId: string, permissions: string[]) => Promise<void>;
  resetAllTestingData: () => Promise<void>;
}

/**
 * Builds PRODUCT (UPDATE) and STOCK_MOVEMENT (CREATE) sync operations for a stock change.
 */
function buildStockAdjustmentOps(
  shopId: string,
  product: Product,
  type: 'RESTOCK' | 'ADJUSTMENT' | 'SALE' | 'RETURN',
  signedDelta: number,
  reason: string | null,
  timestamp: number
): { updatedProduct: Product; movement: StockMovement; operations: SyncOperation[] } {
  const currentQty = Number(product.quantity) || 0;
  const newQty = Math.max(0, Math.round((currentQty + signedDelta) * 1000) / 1000);
  const updatedProduct: Product = {
    ...product,
    quantity: newQty,
    updatedAt: timestamp,
  };

  const movementId = uuid();
  const movement: StockMovement = {
    id: movementId,
    shopId,
    productId: product.id,
    type,
    quantity: signedDelta,
    reason,
    createdAt: timestamp,
  };
  const operations: SyncOperation[] = [
    {
      id: uuid(),
      entityType: 'PRODUCT',
      entityId: product.id,
      operationType: 'UPDATE',
      payload: JSON.stringify(updatedProduct),
      shopId,
      createdAt: timestamp,
    },
    {
      id: uuid(),
      entityType: 'STOCK_MOVEMENT',
      entityId: movementId,
      operationType: 'CREATE',
      payload: JSON.stringify(movement),
      shopId,
      createdAt: timestamp,
    },
  ];

  return { updatedProduct, movement, operations };
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentShop, token, hasPermission, refreshShops } = useAuth();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchaseBills, setPurchaseBills] = useState<PurchaseBill[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<SupplierPayment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(Date.now());
  const [toasts, setToasts] = useState<Toast[]>([]);
  const lastMutationAtRef = useRef<number>(0);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' | 'warning' = 'info') => {
    const id = uuid();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const refreshData = useCallback(async () => {
    if (!currentShop || !token) return;
    const fetchStartedAt = Date.now();
    try {
      // 1. Pull core data from cloud sync
      const syncData = await api.pullData(currentShop.id, 0);

      // Skip overwriting state if a local mutation ran while this poll was in flight
      if (lastMutationAtRef.current > fetchStartedAt) {
        return;
      }

      // Group bill items and payments by billId
      const itemsByBill = new Map<string, BillItem[]>();
      (syncData.billItems || []).forEach((item) => {
        const normalizedItem: BillItem = {
          ...item,
          quantity: Number(item.quantity) || 0,
          sellingPricePaise: Number(item.sellingPricePaise) || 0,
          buyingPricePaise: Number(item.buyingPricePaise) || 0,
          subtotalPaise: Number(item.subtotalPaise) || 0,
        };
        const arr = itemsByBill.get(item.billId) || [];
        arr.push(normalizedItem);
        itemsByBill.set(item.billId, arr);
      });

      const paymentsByBill = new Map<string, Payment[]>();
      const normalizedPayments = (syncData.payments || []).map((p) => {
        const normalized: Payment = {
          ...p,
          amountPaise: Number(p.amountPaise) || 0,
        };
        if (normalized.billId) {
          const arr = paymentsByBill.get(normalized.billId) || [];
          arr.push(normalized);
          paymentsByBill.set(normalized.billId, arr);
        }
        return normalized;
      });

      const populatedBills = (syncData.bills || []).map((b) => {
        const paidPaise = Number(b.paidAmountPaise ?? b.paidAmount ?? 0);
        const billPayments = paymentsByBill.get(b.id) || [];
        const derivedMethod =
          b.paymentMethod ||
          (billPayments.length > 1 ? 'SPLIT' : billPayments[0]?.paymentMethod) ||
          (b.paymentStatus === 'PENDING' && paidPaise === 0 ? 'CREDIT' : 'CASH');
        const derivedSplit =
          b.splitPayments && b.splitPayments.length > 0
            ? b.splitPayments
            : billPayments.length > 1
            ? billPayments.map((p) => ({
                method: (p.paymentMethod === 'UPI' || p.paymentMethod === 'CARD' ? p.paymentMethod : 'CASH') as 'CASH' | 'UPI' | 'CARD',
                amountPaise: p.amountPaise,
              }))
            : undefined;
        return {
          ...b,
          subtotalPaise: Number(b.subtotalPaise) || 0,
          discountPaise: Number(b.discountPaise) || 0,
          roundOffPaise: Number(b.roundOffPaise) || 0,
          grandTotalPaise: Number(b.grandTotalPaise ?? b.totalAmount ?? 0),
          paidAmountPaise: paidPaise,
          pendingAmountPaise: Number(b.pendingAmountPaise) || 0,
          paymentMethod: derivedMethod,
          splitPayments: derivedSplit,
          items: itemsByBill.get(b.id) || [],
        };
      });

      setProducts(
        (syncData.products || []).map((p) => ({
          ...p,
          buyingPricePaise: Number(p.buyingPricePaise) || 0,
          sellingPricePaise: Number(p.sellingPricePaise) || 0,
          quantity: Number(p.quantity) || 0,
          minStockLevel: Number(p.minStockLevel) || 0,
        }))
      );

      // Merge server categories with mobile default categories
      const catMap = new Map<string, Category>();
      DEFAULT_CATEGORIES.forEach((c) => catMap.set(c.id, c));
      (syncData.categories || []).forEach((c) => catMap.set(c.id, c));
      setCategories(Array.from(catMap.values()));

      setCustomers(
        (syncData.customers || []).map((c) => ({
          ...c,
          totalPurchasePaise: Number(c.totalPurchasePaise) || 0,
          outstandingDuePaise: Number(c.outstandingDuePaise) || 0,
        }))
      );
      setBills(populatedBills.sort((a, b) => b.createdAt - a.createdAt));
      setPayments(normalizedPayments);

      setStockMovements(
        (syncData.stockMovements || [])
          .map((m: any) => ({
            id: m.id,
            shopId: m.shopId,
            productId: m.productId,
            type: m.type || 'ADJUSTMENT',
            quantity: Number(m.quantity ?? m.quantityChange ?? 0),
            reason: m.reason ?? m.notes ?? null,
            notes: m.notes ?? null,
            createdAt: Number(m.createdAt) || 0,
          }))
          .sort((a, b) => b.createdAt - a.createdAt)
      );

      setReturns(
        (syncData.returns || [])
          .map((r: any) => ({
            id: r.id,
            shopId: r.shopId,
            billId: r.billId,
            billItemId: r.billItemId,
            productId: r.productId,
            quantityReturned: Number(r.quantityReturned) || 0,
            refundAmountPaise: Number(r.refundAmountPaise) || 0,
            stockRestored: r.stockRestored !== undefined ? Boolean(r.stockRestored) : true,
            reason: r.reason ?? null,
            createdAt: Number(r.createdAt) || 0,
          }))
          .sort((a, b) => b.createdAt - a.createdAt)
      );

      setSuppliers(
        (syncData.suppliers || [])
          .filter((s: any) => !s.deleted)
          .map((s: any) => ({
            ...s,
            totalPurchasePaise: Number(s.totalPurchasePaise) || 0,
            outstandingPayablePaise: Number(s.outstandingPayablePaise) || 0,
          }))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      );

      setPurchaseBills(
        (syncData.purchaseBills || [])
          .map((pb: any) => ({
            ...pb,
            items: Array.isArray(pb.items) ? pb.items : [],
            totalAmountPaise: Number(pb.totalAmountPaise) || 0,
            paidAmountPaise: Number(pb.paidAmountPaise) || 0,
            pendingAmountPaise: Number(pb.pendingAmountPaise) || 0,
          }))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      );

      setSupplierPayments(
        (syncData.supplierPayments || [])
          .map((sp: any) => ({
            ...sp,
            amountPaise: Number(sp.amountPaise) || 0,
            createdAt: Number(sp.createdAt) || 0,
          }))
          .sort((a, b) => b.createdAt - a.createdAt)
      );

      setExpenses(
        (syncData.expenses || [])
          .filter((ex: any) => !ex.deleted)
          .map((ex: any) => ({
            ...ex,
            amountPaise: Number(ex.amountPaise) || 0,
            createdAt: Number(ex.createdAt) || 0,
          }))
          .sort((a, b) => b.createdAt - a.createdAt)
      );

      // 2. Fetch staff only if authorized to view/manage team
      if (hasPermission(['TEAM_MANAGE', 'TEAM_EDIT_PERMISSIONS'])) {
        try {
          const staffRes = await api.getStaff(currentShop.id);
          setStaffList(staffRes.staff || []);
        } catch (_) {}
      } else {
        setStaffList([]);
      }

      setLastSyncedAt(Date.now());
    } catch (err: any) {
      // Background poll silently fails on network jitter; explicit sync displays error
    } finally {
      setIsLoading(false);
    }
  }, [currentShop, token, hasPermission]);

  useEffect(() => {
    if (currentShop && token) {
      setIsLoading(true);
      refreshData();

      // Automatically sync every 5 seconds so changes on mobile immediately appear on web
      const interval = setInterval(() => {
        refreshData();
      }, 5000);

      return () => clearInterval(interval);
    } else {
      setProducts([]);
      setCategories(DEFAULT_CATEGORIES);
      setCustomers([]);
      setBills([]);
      setPayments([]);
      setStockMovements([]);
      setReturns([]);
      setSuppliers([]);
      setPurchaseBills([]);
      setSupplierPayments([]);
      setExpenses([]);
      setStaffList([]);
    }
  }, [currentShop, token, refreshData]);

  // --- Product Operations ---
  const createProduct = async (productData: Omit<Product, 'id' | 'shopId' | 'createdAt' | 'updatedAt'>): Promise<Product> => {
    if (!currentShop) throw new Error('No active shop selected');
    setIsSyncing(true);
    try {
      const res = await api.createProduct(currentShop.id, productData);
      setProducts((prev) => [res.product, ...prev]);
      showToast(`Product "${res.product.name}" added successfully.`, 'success');
      return res.product;
    } catch (err: any) {
      showToast(err.message || 'Failed to add product', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const updateProduct = async (id: string, productData: Partial<Product>): Promise<Product> => {
    if (!currentShop) throw new Error('No active shop selected');
    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      const res = await api.updateProduct(currentShop.id, id, productData);
      lastMutationAtRef.current = Date.now();
      const existing = products.find((p) => p.id === id);
      const updated = res.product || ({ ...existing, ...productData, id, updatedAt: Date.now() } as Product);
      setProducts((prev) => prev.map((p) => (p.id === id ? updated : p)));
      showToast(`Product updated successfully.`, 'success');
      return updated;
    } catch (err: any) {
      showToast(err.message || 'Failed to update product', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const deleteProduct = async (id: string): Promise<void> => {
    if (!currentShop) throw new Error('No active shop selected');
    setIsSyncing(true);
    try {
      await api.deleteProduct(currentShop.id, id);
      setProducts((prev) => prev.filter((p) => p.id !== id));
      showToast('Product deleted.', 'info');
    } catch (err: any) {
      showToast(err.message || 'Failed to delete product', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const updateStock = async (
    productId: string,
    type: 'RESTOCK' | 'ADJUSTMENT' | 'SALE' | 'RETURN',
    quantity: number,
    reason?: string
  ): Promise<void> => {
    if (!currentShop) throw new Error('No active shop selected');
    const existingProduct = products.find((p) => p.id === productId);
    if (!existingProduct) throw new Error('Product not found');

    const now = Date.now();
    const signedDelta = type === 'SALE' ? -Math.abs(quantity) : quantity;
    const { updatedProduct, movement, operations } = buildStockAdjustmentOps(
      currentShop.id,
      existingProduct,
      type,
      signedDelta,
      reason || null,
      now
    );

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, operations);
      lastMutationAtRef.current = Date.now();
      setProducts((prev) => prev.map((p) => (p.id === productId ? updatedProduct : p)));
      setStockMovements((prev) => [movement, ...prev]);
      showToast(`Stock updated: ${type} of ${quantity}`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to update stock', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  // --- Customer Operations ---
  const createCustomer = async (name: string, mobileNumber: string, address?: string): Promise<Customer> => {
    if (!currentShop) throw new Error('No active shop selected');
    const customerId = uuid();
    const now = Date.now();

    const newCustomer: Customer = {
      id: customerId,
      shopId: currentShop.id,
      name: name.trim(),
      mobileNumber: mobileNumber.trim(),
      address: address?.trim() || null,
      totalPurchasePaise: 0,
      outstandingDuePaise: 0,
      createdAt: now,
      updatedAt: now,
    };

    const op: SyncOperation = {
      id: uuid(),
      entityType: 'CUSTOMER',
      entityId: customerId,
      operationType: 'CREATE',
      payload: JSON.stringify(newCustomer),
      shopId: currentShop.id,
      createdAt: now,
    };

    setIsSyncing(true);
    try {
      await api.pushSync(currentShop.id, [op]);
      setCustomers((prev) => [newCustomer, ...prev]);
      showToast(`Customer "${newCustomer.name}" created.`, 'success');
      return newCustomer;
    } catch (err: any) {
      showToast(err.message || 'Failed to create customer', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  // --- POS Billing ---
  const createBill = async (
    customerInfo: { id?: string; name: string; mobileNumber: string },
    items: {
      product: Product;
      quantity: number;
      unitPricePaise?: number;
      subtotalPaise?: number;
      tierName?: string;
      unit?: string;
      stockDeductionQty?: number;
    }[],
    paymentInfo: {
      method: 'CASH' | 'UPI' | 'CARD' | 'CREDIT' | 'SPLIT';
      paidAmountPaise: number;
      receivedAmountPaise?: number;
      changeReturnedPaise?: number;
      discountPaise?: number;
      roundOffPaise?: number;
      splitPayments?: { method: 'CASH' | 'UPI' | 'CARD'; amountPaise: number }[];
    }
  ): Promise<Bill> => {
    if (!currentShop) throw new Error('No active shop selected');
    if (items.length === 0) throw new Error('Cannot create empty bill');

    const billId = uuid();
    const now = Date.now();
    // Unique Bill Number (#1001, #1002, ...) identical to mobile app
    const billNumber = generateBillNumber(bills);

    let subtotalPaise = 0;
    const billItems: BillItem[] = items.map((item) => {
      const unitPrice = item.unitPricePaise !== undefined ? item.unitPricePaise : item.product.sellingPricePaise;
      const lineSubtotal = Math.round(
        item.subtotalPaise !== undefined ? item.subtotalPaise : unitPrice * item.quantity
      );
      subtotalPaise += lineSubtotal;
      return {
        id: uuid(),
        shopId: currentShop.id,
        billId: billId,
        productId: item.product.id,
        productNameSnapshot: item.tierName ? `${item.product.name} (${item.tierName})` : item.product.name,
        quantity: item.quantity,
        unit: item.unit || item.product.unit,
        sellingPricePaise: Math.round(unitPrice),
        buyingPricePaise: Math.round(item.product.buyingPricePaise || 0),
        subtotalPaise: lineSubtotal,
        tierName: item.tierName,
      };
    });

    const discountPaise = Math.max(0, Math.min(subtotalPaise, Math.round(paymentInfo.discountPaise || 0)));
    const roundOffPaise = Math.round(paymentInfo.roundOffPaise || 0);
    const grandTotalPaise = Math.max(0, subtotalPaise - discountPaise + roundOffPaise);
    const paidAmount = Math.min(paymentInfo.paidAmountPaise, grandTotalPaise);
    const receivedAmount = paymentInfo.receivedAmountPaise !== undefined ? paymentInfo.receivedAmountPaise : paidAmount;
    const changeReturned = paymentInfo.changeReturnedPaise !== undefined ? paymentInfo.changeReturnedPaise : Math.max(0, receivedAmount - grandTotalPaise);
    const pendingAmount = grandTotalPaise - paidAmount;

    let paymentStatus: 'PAID' | 'PARTIALLY_PAID' | 'PENDING' = 'PAID';
    if (pendingAmount > 0 && paidAmount > 0) {
      paymentStatus = 'PARTIALLY_PAID';
    } else if (pendingAmount === grandTotalPaise && grandTotalPaise > 0) {
      paymentStatus = 'PENDING';
    }

    let remainingToAllocate = paidAmount;
    const normalizedSplits = (paymentInfo.splitPayments || [])
      .filter((s) => s.amountPaise > 0)
      .map((s) => {
        const allocated = Math.min(s.amountPaise, remainingToAllocate);
        remainingToAllocate -= allocated;
        return { method: s.method, amountPaise: allocated };
      })
      .filter((s) => s.amountPaise > 0);

    const newBill: Bill = {
      id: billId,
      shopId: currentShop.id,
      billNumber,
      customerId: customerInfo.id || null,
      customerNameSnapshot: customerInfo.name || 'Walk-in Customer',
      customerMobileSnapshot: customerInfo.mobileNumber || '',
      subtotalPaise,
      discountPaise,
      roundOffPaise,
      grandTotalPaise,
      paidAmountPaise: paidAmount,
      receivedAmountPaise: receivedAmount,
      changeReturnedPaise: changeReturned,
      pendingAmountPaise: pendingAmount,
      paymentMethod: paymentInfo.method,
      splitPayments: paymentInfo.method === 'SPLIT' ? normalizedSplits : undefined,
      paymentStatus,
      items: billItems,
      createdAt: now,
      updatedAt: now,
    };

    const operations: SyncOperation[] = [];

    // 1. Bill operation
    operations.push({
      id: uuid(),
      entityType: 'BILL',
      entityId: billId,
      operationType: 'CREATE',
      payload: JSON.stringify(newBill),
      shopId: currentShop.id,
      createdAt: now,
    });

    // 2. Bill Items operations
    billItems.forEach((bi) => {
      operations.push({
        id: uuid(),
        entityType: 'BILL_ITEM',
        entityId: bi.id,
        operationType: 'CREATE',
        payload: JSON.stringify(bi),
        shopId: currentShop.id,
        createdAt: now,
      });
    });

    // 3. Payment record(s) if paid amount > 0
    if (paidAmount > 0) {
      const legsToRecord: { method: Payment['paymentMethod']; amountPaise: number }[] =
        paymentInfo.method === 'SPLIT' && normalizedSplits.length > 0
          ? normalizedSplits
          : [{ method: paymentInfo.method === 'SPLIT' ? 'CASH' : paymentInfo.method, amountPaise: paidAmount }];

      const createdPayments: Payment[] = legsToRecord.map((leg) => {
        const paymentRecord: Payment = {
          id: uuid(),
          shopId: currentShop.id,
          billId: billId,
          customerId: customerInfo.id || null,
          amountPaise: leg.amountPaise,
          paymentMethod: leg.method,
          createdAt: now,
        };
        operations.push({
          id: uuid(),
          entityType: 'PAYMENT',
          entityId: paymentRecord.id,
          operationType: 'CREATE',
          payload: JSON.stringify(paymentRecord),
          shopId: currentShop.id,
          createdAt: now,
        });
        return paymentRecord;
      });
      setPayments((prev) => [...createdPayments, ...prev]);
    }

    // 4. Update customer due if customer exists and has pending balance or purchase
    if (customerInfo.id) {
      const matchedCustomer = customers.find((c) => c.id === customerInfo.id);
      if (matchedCustomer) {
        const updatedCustomer: Customer = {
          ...matchedCustomer,
          totalPurchasePaise: matchedCustomer.totalPurchasePaise + grandTotalPaise,
          outstandingDuePaise: matchedCustomer.outstandingDuePaise + pendingAmount,
          updatedAt: now,
        };
        operations.push({
          id: uuid(),
          entityType: 'CUSTOMER',
          entityId: matchedCustomer.id,
          operationType: 'UPDATE',
          payload: JSON.stringify(updatedCustomer),
          shopId: currentShop.id,
          createdAt: now,
        });
        setCustomers((prev) => prev.map((c) => (c.id === customerInfo.id ? updatedCustomer : c)));
      }
    }

    // 5. Deduct sold quantities from product stock and record stock movements
    const deductionByProductId = new Map<string, { product: Product; totalDeducted: number }>();
    items.forEach((item) => {
      const ded = item.stockDeductionQty !== undefined ? item.stockDeductionQty : item.quantity;
      const existing = deductionByProductId.get(item.product.id);
      if (existing) {
        existing.totalDeducted += ded;
      } else {
        deductionByProductId.set(item.product.id, { product: item.product, totalDeducted: ded });
      }
    });

    const updatedProductsMap = new Map<string, Product>();
    const newMovements: StockMovement[] = [];
    deductionByProductId.forEach(({ product, totalDeducted }, productId) => {
      const latestProduct = products.find((p) => p.id === productId) || product;
      const { updatedProduct, movement, operations: stockOps } = buildStockAdjustmentOps(
        currentShop.id,
        latestProduct,
        'SALE',
        -totalDeducted,
        `Bill ${billNumber}`,
        now
      );
      updatedProductsMap.set(productId, updatedProduct);
      newMovements.push(movement);
      operations.push(...stockOps);
    });

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, operations);
      lastMutationAtRef.current = Date.now();
      setBills((prev) => [newBill, ...prev]);

      // Apply deducted quantities and stock movements to local state immediately
      setProducts((prev) => prev.map((p) => updatedProductsMap.get(p.id) || p));
      if (newMovements.length > 0) {
        setStockMovements((prev) => [...newMovements, ...prev]);
      }

      showToast(`Bill ${billNumber} generated successfully!`, 'success');
      return newBill;
    } catch (err: any) {
      showToast(err.message || 'Failed to save bill', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  // --- Update Existing Bill (recalculates stock delta, customer Khata, items, and payments) ---
  const updateBill = async (
    billId: string,
    customerInfo: { id?: string; name: string; mobileNumber: string },
    items: {
      product: Product;
      quantity: number;
      unitPricePaise?: number;
      subtotalPaise?: number;
      unit?: string;
      stockDeductionQty?: number;
    }[],
    paymentInfo: {
      method: 'CASH' | 'UPI' | 'CARD' | 'CREDIT' | 'SPLIT';
      paidAmountPaise: number;
      discountPaise?: number;
      roundOffPaise?: number;
    }
  ): Promise<Bill> => {
    if (!currentShop) throw new Error('No active shop selected');
    const oldBill = bills.find((b) => b.id === billId);
    if (!oldBill) throw new Error('Invoice not found');
    if (items.length === 0) throw new Error('Invoice must contain at least one item');

    const now = Date.now();
    const operations: SyncOperation[] = [];

    const newBillItems: BillItem[] = items.map((item) => {
      const rate = item.unitPricePaise !== undefined ? item.unitPricePaise : item.product.sellingPricePaise;
      const lineSub = item.subtotalPaise !== undefined ? item.subtotalPaise : Math.round(rate * item.quantity);
      return {
        id: uuid(),
        shopId: currentShop.id,
        billId,
        productId: item.product.id,
        productNameSnapshot: item.product.name,
        quantity: item.quantity,
        unit: item.unit || item.product.unit,
        sellingPricePaise: Math.round(rate),
        buyingPricePaise: item.product.buyingPricePaise,
        subtotalPaise: Math.round(lineSub),
      };
    });

    const subtotalPaise = newBillItems.reduce((sum, it) => sum + it.subtotalPaise, 0);
    const discountPaise = Math.max(0, Math.min(subtotalPaise, Math.round(paymentInfo.discountPaise || 0)));
    const afterDiscount = Math.max(0, subtotalPaise - discountPaise);
    const roundOffPaise = Math.round(paymentInfo.roundOffPaise || 0);
    const grandTotalPaise = Math.max(0, afterDiscount + roundOffPaise);

    const paidAmount =
      paymentInfo.method === 'CREDIT'
        ? 0
        : Math.min(Math.max(0, Math.round(paymentInfo.paidAmountPaise)), grandTotalPaise);
    const pendingAmount = Math.max(0, grandTotalPaise - paidAmount);
    const paymentStatus: Bill['paymentStatus'] =
      pendingAmount === 0 ? 'PAID' : paidAmount > 0 ? 'PARTIALLY_PAID' : 'PENDING';

    const updatedBill: Bill = {
      ...oldBill,
      customerId: customerInfo.id || null,
      customerNameSnapshot: customerInfo.name || 'Walk-in Customer',
      customerMobileSnapshot: customerInfo.mobileNumber || '',
      subtotalPaise,
      discountPaise,
      roundOffPaise,
      grandTotalPaise,
      paidAmountPaise: paidAmount,
      pendingAmountPaise: pendingAmount,
      paymentMethod: paymentInfo.method === 'SPLIT' ? 'CASH' : paymentInfo.method,
      splitPayments: undefined,
      paymentStatus,
      items: newBillItems,
      updatedAt: now,
    };

    // 1. Delete old bill items and push new ones
    (oldBill.items || []).forEach((oldItem) => {
      operations.push({
        id: uuid(),
        entityType: 'BILL_ITEM',
        entityId: oldItem.id,
        operationType: 'DELETE',
        payload: JSON.stringify(oldItem),
        shopId: currentShop.id,
        createdAt: now,
      });
    });
    newBillItems.forEach((bi) => {
      operations.push({
        id: uuid(),
        entityType: 'BILL_ITEM',
        entityId: bi.id,
        operationType: 'CREATE',
        payload: JSON.stringify(bi),
        shopId: currentShop.id,
        createdAt: now,
      });
    });

    // 2. Replace linked payments for this bill
    const oldLinkedPayments = payments.filter((p) => p.billId === billId);
    oldLinkedPayments.forEach((p) => {
      operations.push({
        id: uuid(),
        entityType: 'PAYMENT',
        entityId: p.id,
        operationType: 'DELETE',
        payload: JSON.stringify(p),
        shopId: currentShop.id,
        createdAt: now,
      });
    });

    const newLinkedPayments: Payment[] = [];
    if (paidAmount > 0) {
      const pMethod: Payment['paymentMethod'] =
        paymentInfo.method === 'UPI' || paymentInfo.method === 'CARD' ? paymentInfo.method : 'CASH';
      const newPay: Payment = {
        id: uuid(),
        shopId: currentShop.id,
        billId,
        customerId: customerInfo.id || null,
        amountPaise: paidAmount,
        paymentMethod: pMethod,
        createdAt: oldBill.createdAt,
      };
      newLinkedPayments.push(newPay);
      operations.push({
        id: uuid(),
        entityType: 'PAYMENT',
        entityId: newPay.id,
        operationType: 'CREATE',
        payload: JSON.stringify(newPay),
        shopId: currentShop.id,
        createdAt: now,
      });
    }

    operations.push({
      id: uuid(),
      entityType: 'BILL',
      entityId: billId,
      operationType: 'UPDATE',
      payload: JSON.stringify(updatedBill),
      shopId: currentShop.id,
      createdAt: now,
    });

    // 3. Reconcile customer purchase & pending due totals
    const updatedCustomersMap = new Map<string, Customer>();
    if (oldBill.customerId) {
      const oldCust = customers.find((c) => c.id === oldBill.customerId);
      if (oldCust) {
        const nextCust: Customer = {
          ...oldCust,
          totalPurchasePaise: Math.max(0, oldCust.totalPurchasePaise - oldBill.grandTotalPaise),
          outstandingDuePaise: Math.max(0, oldCust.outstandingDuePaise - oldBill.pendingAmountPaise),
          updatedAt: now,
        };
        updatedCustomersMap.set(oldCust.id, nextCust);
      }
    }
    if (customerInfo.id) {
      const baseNewCust = updatedCustomersMap.get(customerInfo.id) || customers.find((c) => c.id === customerInfo.id);
      if (baseNewCust) {
        const nextCust: Customer = {
          ...baseNewCust,
          totalPurchasePaise: baseNewCust.totalPurchasePaise + grandTotalPaise,
          outstandingDuePaise: baseNewCust.outstandingDuePaise + pendingAmount,
          updatedAt: now,
        };
        updatedCustomersMap.set(baseNewCust.id, nextCust);
      }
    }
    updatedCustomersMap.forEach((cust) => {
      operations.push({
        id: uuid(),
        entityType: 'CUSTOMER',
        entityId: cust.id,
        operationType: 'UPDATE',
        payload: JSON.stringify(cust),
        shopId: currentShop.id,
        createdAt: now,
      });
    });

    // 4. Reconcile stock delta per product (restore old deducted - deduct new)
    const oldDeductions = new Map<string, number>();
    (oldBill.items || []).forEach((oldItem) => {
      const prod = products.find((p) => p.id === oldItem.productId);
      const factor = prod ? getUnitConversionFactor(prod.unit, oldItem.unit) : 1;
      const qtyInBase = (Number(oldItem.quantity) || 0) * factor;
      oldDeductions.set(oldItem.productId, (oldDeductions.get(oldItem.productId) || 0) + qtyInBase);
    });

    const newDeductions = new Map<string, number>();
    items.forEach((item) => {
      const ded = item.stockDeductionQty !== undefined ? item.stockDeductionQty : item.quantity;
      newDeductions.set(item.product.id, (newDeductions.get(item.product.id) || 0) + ded);
    });

    const allProductIds = new Set([...oldDeductions.keys(), ...newDeductions.keys()]);
    const updatedProductsMap = new Map<string, Product>();
    const newMovements: StockMovement[] = [];
    allProductIds.forEach((productId) => {
      const oldQty = oldDeductions.get(productId) || 0;
      const newQty = newDeductions.get(productId) || 0;
      const stockDelta = Math.round((oldQty - newQty) * 1000) / 1000;
      if (Math.abs(stockDelta) < 0.0001) return;
      const prod = products.find((p) => p.id === productId);
      if (!prod) return;
      const { updatedProduct, movement, operations: stockOps } = buildStockAdjustmentOps(
        currentShop.id,
        prod,
        'ADJUSTMENT',
        stockDelta,
        `Edited Bill ${oldBill.billNumber}`,
        now
      );
      updatedProductsMap.set(productId, updatedProduct);
      newMovements.push(movement);
      operations.push(...stockOps);
    });

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, operations);
      lastMutationAtRef.current = Date.now();
      setBills((prev) => prev.map((b) => (b.id === billId ? updatedBill : b)));
      setPayments((prev) => [...newLinkedPayments, ...prev.filter((p) => p.billId !== billId)]);
      if (updatedCustomersMap.size > 0) {
        setCustomers((prev) => prev.map((c) => updatedCustomersMap.get(c.id) || c));
      }
      if (updatedProductsMap.size > 0) {
        setProducts((prev) => prev.map((p) => updatedProductsMap.get(p.id) || p));
      }
      if (newMovements.length > 0) {
        setStockMovements((prev) => [...newMovements, ...prev]);
      }
      showToast(`Bill ${oldBill.billNumber} updated & stock reconciled.`, 'success');
      return updatedBill;
    } catch (err: any) {
      showToast(err.message || 'Failed to update bill', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  // --- Delete / Void Bill (restores remaining stock, reverses Khata, removes bill/payments) ---
  const deleteBill = async (billId: string): Promise<void> => {
    if (!currentShop) throw new Error('No active shop selected');
    const bill = bills.find((b) => b.id === billId);
    if (!bill) throw new Error('Invoice not found');

    const now = Date.now();
    const operations: SyncOperation[] = [];

    // Already-restored quantities from partial returns so we don't double-restore stock
    const alreadyRestoredByItem = new Map<string, number>();
    returns
      .filter((r) => r.billId === billId && r.stockRestored)
      .forEach((r) => {
        alreadyRestoredByItem.set(
          r.billItemId,
          (alreadyRestoredByItem.get(r.billItemId) || 0) + (Number(r.quantityReturned) || 0)
        );
      });

    // Restore stock for each bill item
    const restoreByProductId = new Map<string, number>();
    (bill.items || []).forEach((item) => {
      const prod = products.find((p) => p.id === item.productId);
      if (!prod) return;
      const alreadyReturned = alreadyRestoredByItem.get(item.id) || 0;
      const remainingQty = Math.max(0, (Number(item.quantity) || 0) - alreadyReturned);
      if (remainingQty <= 0) return;
      const factor = getUnitConversionFactor(prod.unit, item.unit);
      const restoreBaseQty = remainingQty * factor;
      restoreByProductId.set(item.productId, (restoreByProductId.get(item.productId) || 0) + restoreBaseQty);
    });

    const updatedProductsMap = new Map<string, Product>();
    const newMovements: StockMovement[] = [];
    restoreByProductId.forEach((restoreQty, productId) => {
      const prod = products.find((p) => p.id === productId);
      if (!prod) return;
      const cleanQty = Math.round(restoreQty * 1000) / 1000;
      if (cleanQty <= 0) return;
      const { updatedProduct, movement, operations: stockOps } = buildStockAdjustmentOps(
        currentShop.id,
        prod,
        'ADJUSTMENT',
        cleanQty,
        `Deleted Bill ${bill.billNumber}`,
        now
      );
      updatedProductsMap.set(productId, updatedProduct);
      newMovements.push(movement);
      operations.push(...stockOps);
    });

    // Reverse customer totals if attached
    let updatedCustomer: Customer | null = null;
    if (bill.customerId) {
      const cust = customers.find((c) => c.id === bill.customerId);
      if (cust) {
        updatedCustomer = {
          ...cust,
          totalPurchasePaise: Math.max(0, cust.totalPurchasePaise - bill.grandTotalPaise),
          outstandingDuePaise: Math.max(0, cust.outstandingDuePaise - bill.pendingAmountPaise),
          updatedAt: now,
        };
        operations.push({
          id: uuid(),
          entityType: 'CUSTOMER',
          entityId: cust.id,
          operationType: 'UPDATE',
          payload: JSON.stringify(updatedCustomer),
          shopId: currentShop.id,
          createdAt: now,
        });
      }
    }

    // Delete bill payments, items, returns, and bill itself
    payments
      .filter((p) => p.billId === billId)
      .forEach((p) => {
        operations.push({
          id: uuid(),
          entityType: 'PAYMENT',
          entityId: p.id,
          operationType: 'DELETE',
          payload: JSON.stringify(p),
          shopId: currentShop.id,
          createdAt: now,
        });
      });

    (bill.items || []).forEach((bi) => {
      operations.push({
        id: uuid(),
        entityType: 'BILL_ITEM',
        entityId: bi.id,
        operationType: 'DELETE',
        payload: JSON.stringify(bi),
        shopId: currentShop.id,
        createdAt: now,
      });
    });

    returns
      .filter((r) => r.billId === billId)
      .forEach((r) => {
        operations.push({
          id: uuid(),
          entityType: 'RETURN',
          entityId: r.id,
          operationType: 'DELETE',
          payload: JSON.stringify(r),
          shopId: currentShop.id,
          createdAt: now,
        });
      });

    operations.push({
      id: uuid(),
      entityType: 'BILL',
      entityId: billId,
      operationType: 'DELETE',
      payload: JSON.stringify(bill),
      shopId: currentShop.id,
      createdAt: now,
    });

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, operations);
      lastMutationAtRef.current = Date.now();
      setBills((prev) => prev.filter((b) => b.id !== billId));
      setPayments((prev) => prev.filter((p) => p.billId !== billId));
      setReturns((prev) => prev.filter((r) => r.billId !== billId));
      if (updatedCustomer) {
        setCustomers((prev) => prev.map((c) => (c.id === updatedCustomer!.id ? updatedCustomer! : c)));
      }
      if (updatedProductsMap.size > 0) {
        setProducts((prev) => prev.map((p) => updatedProductsMap.get(p.id) || p));
      }
      if (newMovements.length > 0) {
        setStockMovements((prev) => [...newMovements, ...prev]);
      }
      showToast(`Bill ${bill.billNumber} deleted & stock restored.`, 'info');
    } catch (err: any) {
      showToast(err.message || 'Failed to delete bill', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  // --- Sales Returns & Refunds ---
  const processReturn = async ({
    billId,
    billItemId,
    quantityToReturn,
    stockRestored,
    reason,
  }: {
    billId: string;
    billItemId: string;
    quantityToReturn: number;
    stockRestored: boolean;
    reason?: string;
  }): Promise<ReturnRecord> => {
    if (!currentShop) throw new Error('No active shop selected');
    if (quantityToReturn <= 0) throw new Error('Return quantity must be greater than zero');

    const bill = bills.find((b) => b.id === billId);
    if (!bill) throw new Error('Bill not found');
    const billItem = (bill.items || []).find((i) => i.id === billItemId);
    if (!billItem) throw new Error('Bill item not found');

    const prevReturned = returns
      .filter((r) => r.billItemId === billItemId)
      .reduce((sum, r) => sum + r.quantityReturned, 0);
    const availableForReturn = Math.max(0, Math.round((billItem.quantity - prevReturned) * 10000) / 10000);

    if (quantityToReturn > availableForReturn + 0.0001) {
      throw new Error(`Return quantity exceeds remaining ${availableForReturn} ${billItem.unit}`);
    }

    const cleanReturnQty = Math.min(Math.round(quantityToReturn * 10000) / 10000, availableForReturn);
    const lineUnitRefund = billItem.quantity > 0 ? billItem.subtotalPaise / billItem.quantity : billItem.sellingPricePaise;
    const refundAmountPaise = Math.min(billItem.subtotalPaise, Math.round(lineUnitRefund * cleanReturnQty));
    const now = Date.now();

    const returnRecord: ReturnRecord = {
      id: uuid(),
      shopId: currentShop.id,
      billId,
      billItemId,
      productId: billItem.productId,
      quantityReturned: cleanReturnQty,
      refundAmountPaise,
      stockRestored,
      reason: reason?.trim() || null,
      createdAt: now,
    };

    const operations: SyncOperation[] = [
      {
        id: uuid(),
        entityType: 'RETURN',
        entityId: returnRecord.id,
        operationType: 'CREATE',
        payload: JSON.stringify(returnRecord),
        shopId: currentShop.id,
        createdAt: now,
      },
    ];

    let updatedProduct: Product | null = null;
    let newMovement: StockMovement | null = null;

    if (stockRestored) {
      const targetProduct = products.find((p) => p.id === billItem.productId);
      if (targetProduct) {
        const factor = getUnitConversionFactor(targetProduct.unit, billItem.unit);
        const restoredBaseQty = Math.round(cleanReturnQty * factor * 1000) / 1000;
        const reasonNote = `Return for Bill ${bill.billNumber}${reason?.trim() ? `: ${reason.trim()}` : ''}`;
        const stockRes = buildStockAdjustmentOps(
          currentShop.id,
          targetProduct,
          'RETURN',
          restoredBaseQty,
          reasonNote,
          now
        );
        updatedProduct = stockRes.updatedProduct;
        newMovement = stockRes.movement;
        operations.push(...stockRes.operations);
      }
    }

    // Adjust unpaid Khata credit balance if the bill still has pending dues
    let updatedBill: Bill | null = null;
    let updatedCustomer: Customer | null = null;
    if (bill.pendingAmountPaise > 0) {
      const creditReduction = Math.min(bill.pendingAmountPaise, refundAmountPaise);
      const nextPending = Math.max(0, bill.pendingAmountPaise - creditReduction);
      const nextStatus: Bill['paymentStatus'] =
        nextPending === 0 ? 'PAID' : bill.paidAmountPaise > 0 ? 'PARTIALLY_PAID' : 'PENDING';
      updatedBill = {
        ...bill,
        pendingAmountPaise: nextPending,
        paymentStatus: nextStatus,
        updatedAt: now,
      };
      operations.push({
        id: uuid(),
        entityType: 'BILL',
        entityId: bill.id,
        operationType: 'UPDATE',
        payload: JSON.stringify(updatedBill),
        shopId: currentShop.id,
        createdAt: now,
      });

      if (bill.customerId) {
        const cust = customers.find((c) => c.id === bill.customerId);
        if (cust) {
          updatedCustomer = {
            ...cust,
            totalPurchasePaise: Math.max(0, cust.totalPurchasePaise - refundAmountPaise),
            outstandingDuePaise: Math.max(0, cust.outstandingDuePaise - creditReduction),
            updatedAt: now,
          };
          operations.push({
            id: uuid(),
            entityType: 'CUSTOMER',
            entityId: cust.id,
            operationType: 'UPDATE',
            payload: JSON.stringify(updatedCustomer),
            shopId: currentShop.id,
            createdAt: now,
          });
        }
      }
    }

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, operations);
      lastMutationAtRef.current = Date.now();
      setReturns((prev) => [returnRecord, ...prev]);
      if (updatedProduct) {
        setProducts((prev) => prev.map((p) => (p.id === updatedProduct!.id ? updatedProduct! : p)));
      }
      if (newMovement) {
        setStockMovements((prev) => [newMovement!, ...prev]);
      }
      if (updatedBill) {
        setBills((prev) => prev.map((b) => (b.id === updatedBill!.id ? updatedBill! : b)));
      }
      if (updatedCustomer) {
        setCustomers((prev) => prev.map((c) => (c.id === updatedCustomer!.id ? updatedCustomer! : c)));
      }
      showToast(`Return processed for ${billItem.productNameSnapshot}`, 'success');
      return returnRecord;
    } catch (err: any) {
      showToast(err.message || 'Failed to process return', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  // --- Record Payment / Clear Customer Due ---
  const recordCustomerPayment = async (customerId: string, amountPaise: number, paymentMethod: 'CASH' | 'UPI' | 'CARD') => {
    if (!currentShop) throw new Error('No active shop selected');
    const customer = customers.find((c) => c.id === customerId);
    if (!customer) throw new Error('Customer not found');
    if (amountPaise <= 0) throw new Error('Payment amount must be greater than zero');

    const paymentId = uuid();
    const now = Date.now();

    const paymentRecord: Payment = {
      id: paymentId,
      shopId: currentShop.id,
      customerId,
      amountPaise,
      paymentMethod,
      createdAt: now,
    };

    const updatedDue = Math.max(0, customer.outstandingDuePaise - amountPaise);
    const updatedCustomer: Customer = {
      ...customer,
      outstandingDuePaise: updatedDue,
      updatedAt: now,
    };

    const operations: SyncOperation[] = [
      {
        id: uuid(),
        entityType: 'PAYMENT',
        entityId: paymentId,
        operationType: 'CREATE',
        payload: JSON.stringify(paymentRecord),
        shopId: currentShop.id,
        createdAt: now,
      },
      {
        id: uuid(),
        entityType: 'CUSTOMER',
        entityId: customerId,
        operationType: 'UPDATE',
        payload: JSON.stringify(updatedCustomer),
        shopId: currentShop.id,
        createdAt: now,
      },
    ];

    // Settle customer's open partial/pending bills (oldest first) so bill statuses stay synced
    let remainingToSettle = amountPaise;
    const updatedBillsMap = new Map<string, Bill>();
    const openCustomerBills = bills
      .filter((b) => b.customerId === customerId && b.pendingAmountPaise > 0)
      .sort((a, b) => a.createdAt - b.createdAt);

    for (const bill of openCustomerBills) {
      if (remainingToSettle <= 0) break;
      const settleAmt = Math.min(bill.pendingAmountPaise, remainingToSettle);
      remainingToSettle -= settleAmt;
      const nextPaid = bill.paidAmountPaise + settleAmt;
      const nextPending = Math.max(0, bill.pendingAmountPaise - settleAmt);
      const nextStatus: Bill['paymentStatus'] = nextPending === 0 ? 'PAID' : 'PARTIALLY_PAID';
      const updatedBill: Bill = {
        ...bill,
        paidAmountPaise: nextPaid,
        pendingAmountPaise: nextPending,
        paymentStatus: nextStatus,
        updatedAt: now,
      };
      updatedBillsMap.set(bill.id, updatedBill);
      operations.push({
        id: uuid(),
        entityType: 'BILL',
        entityId: bill.id,
        operationType: 'UPDATE',
        payload: JSON.stringify(updatedBill),
        shopId: currentShop.id,
        createdAt: now,
      });
    }

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, operations);
      lastMutationAtRef.current = Date.now();
      setPayments((prev) => [paymentRecord, ...prev]);
      setCustomers((prev) => prev.map((c) => (c.id === customerId ? updatedCustomer : c)));
      if (updatedBillsMap.size > 0) {
        setBills((prev) => prev.map((b) => updatedBillsMap.get(b.id) || b));
      }
      showToast('Payment recorded successfully.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to record payment', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  // --- Record Payment Against a Specific Invoice (Walk-in or Registered) ---
  const recordBillPayment = async (billId: string, amountPaise: number, paymentMethod: 'CASH' | 'UPI' | 'CARD') => {
    if (!currentShop) throw new Error('No active shop selected');
    const bill = bills.find((b) => b.id === billId);
    if (!bill) throw new Error('Bill not found');
    if (bill.pendingAmountPaise <= 0) throw new Error('This invoice is already fully paid');
    if (amountPaise <= 0) throw new Error('Payment amount must be greater than zero');

    const appliedPaise = Math.min(amountPaise, bill.pendingAmountPaise);
    const now = Date.now();
    const paymentId = uuid();

    const paymentRecord: Payment = {
      id: paymentId,
      shopId: currentShop.id,
      billId: bill.id,
      customerId: bill.customerId || null,
      amountPaise: appliedPaise,
      paymentMethod,
      createdAt: now,
    };

    const nextPaid = bill.paidAmountPaise + appliedPaise;
    const nextPending = Math.max(0, bill.pendingAmountPaise - appliedPaise);
    const nextStatus: Bill['paymentStatus'] = nextPending === 0 ? 'PAID' : 'PARTIALLY_PAID';

    const updatedBill: Bill = {
      ...bill,
      paidAmountPaise: nextPaid,
      pendingAmountPaise: nextPending,
      paymentStatus: nextStatus,
      updatedAt: now,
    };

    const operations: SyncOperation[] = [
      {
        id: uuid(),
        entityType: 'PAYMENT',
        entityId: paymentId,
        operationType: 'CREATE',
        payload: JSON.stringify(paymentRecord),
        shopId: currentShop.id,
        createdAt: now,
      },
      {
        id: uuid(),
        entityType: 'BILL',
        entityId: bill.id,
        operationType: 'UPDATE',
        payload: JSON.stringify(updatedBill),
        shopId: currentShop.id,
        createdAt: now,
      },
    ];

    let updatedCustomer: Customer | null = null;
    if (bill.customerId) {
      const cust = customers.find((c) => c.id === bill.customerId);
      if (cust) {
        updatedCustomer = {
          ...cust,
          outstandingDuePaise: Math.max(0, cust.outstandingDuePaise - appliedPaise),
          updatedAt: now,
        };
        operations.push({
          id: uuid(),
          entityType: 'CUSTOMER',
          entityId: cust.id,
          operationType: 'UPDATE',
          payload: JSON.stringify(updatedCustomer),
          shopId: currentShop.id,
          createdAt: now,
        });
      }
    }

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, operations);
      lastMutationAtRef.current = Date.now();
      setPayments((prev) => [paymentRecord, ...prev]);
      setBills((prev) => prev.map((b) => (b.id === bill.id ? updatedBill : b)));
      if (updatedCustomer) {
        setCustomers((prev) => prev.map((c) => (c.id === updatedCustomer!.id ? updatedCustomer! : c)));
      }
      showToast(
        nextPending === 0
          ? `Bill ${bill.billNumber} marked as PAID!`
          : `Collected ₹${(appliedPaise / 100).toFixed(2)} on Bill ${bill.billNumber}`,
        'success'
      );
    } catch (err: any) {
      showToast(err.message || 'Failed to record bill payment', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  // --- Suppliers, Purchase Bills & Expenses ---
  const createSupplier = async (name: string, mobileNumber: string, address?: string): Promise<Supplier> => {
    if (!currentShop) throw new Error('No active shop selected');
    const now = Date.now();
    const supplier: Supplier = {
      id: uuid(),
      shopId: currentShop.id,
      name: name.trim(),
      mobileNumber: mobileNumber.trim(),
      address: address?.trim() || null,
      totalPurchasePaise: 0,
      outstandingPayablePaise: 0,
      createdAt: now,
      updatedAt: now,
    };

    const op: SyncOperation = {
      id: uuid(),
      entityType: 'SUPPLIER',
      entityId: supplier.id,
      operationType: 'CREATE',
      payload: JSON.stringify(supplier),
      shopId: currentShop.id,
      createdAt: now,
    };

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, [op]);
      lastMutationAtRef.current = Date.now();
      setSuppliers((prev) => [supplier, ...prev]);
      showToast(`Supplier "${supplier.name}" added.`, 'success');
      return supplier;
    } catch (err: any) {
      showToast(err.message || 'Failed to add supplier', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const updateSupplier = async (
    id: string,
    data: { name: string; mobileNumber: string; address?: string }
  ): Promise<Supplier> => {
    if (!currentShop) throw new Error('No active shop selected');
    const existing = suppliers.find((s) => s.id === id);
    if (!existing) throw new Error('Supplier not found');
    const now = Date.now();
    const updatedSupplier: Supplier = {
      ...existing,
      name: data.name.trim(),
      mobileNumber: data.mobileNumber.trim(),
      address: data.address?.trim() || null,
      updatedAt: now,
    };

    const operations: SyncOperation[] = [
      {
        id: uuid(),
        entityType: 'SUPPLIER',
        entityId: id,
        operationType: 'UPDATE',
        payload: JSON.stringify(updatedSupplier),
        shopId: currentShop.id,
        createdAt: now,
      },
    ];

    const updatedBillsMap = new Map<string, PurchaseBill>();
    if (existing.name !== updatedSupplier.name) {
      purchaseBills
        .filter((pb) => pb.supplierId === id)
        .forEach((pb) => {
          const nextPb: PurchaseBill = {
            ...pb,
            supplierNameSnapshot: updatedSupplier.name,
            updatedAt: now,
          };
          updatedBillsMap.set(pb.id, nextPb);
          operations.push({
            id: uuid(),
            entityType: 'PURCHASE_BILL',
            entityId: pb.id,
            operationType: 'UPDATE',
            payload: JSON.stringify(nextPb),
            shopId: currentShop.id,
            createdAt: now,
          });
        });
    }

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, operations);
      lastMutationAtRef.current = Date.now();
      setSuppliers((prev) => prev.map((s) => (s.id === id ? updatedSupplier : s)));
      if (updatedBillsMap.size > 0) {
        setPurchaseBills((prev) => prev.map((pb) => updatedBillsMap.get(pb.id) || pb));
      }
      showToast(`Supplier "${updatedSupplier.name}" updated.`, 'success');
      return updatedSupplier;
    } catch (err: any) {
      showToast(err.message || 'Failed to update supplier', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const deleteSupplier = async (id: string): Promise<void> => {
    if (!currentShop) throw new Error('No active shop selected');
    const existing = suppliers.find((s) => s.id === id);
    if (!existing) throw new Error('Supplier not found');

    const linkedBills = purchaseBills.filter((pb) => pb.supplierId === id);
    if (linkedBills.length > 0) {
      throw new Error(`Delete this supplier's ${linkedBills.length} purchase bill(s) first before removing the supplier.`);
    }

    const now = Date.now();
    const op: SyncOperation = {
      id: uuid(),
      entityType: 'SUPPLIER',
      entityId: id,
      operationType: 'DELETE',
      payload: JSON.stringify({ ...existing, deleted: true, updatedAt: now }),
      shopId: currentShop.id,
      createdAt: now,
    };

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, [op]);
      lastMutationAtRef.current = Date.now();
      setSuppliers((prev) => prev.filter((s) => s.id !== id));
      showToast(`Supplier "${existing.name}" deleted.`, 'info');
    } catch (err: any) {
      showToast(err.message || 'Failed to delete supplier', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const createPurchaseBill = async ({
    supplierId,
    items,
    paidAmountPaise,
    paymentMethod,
    notes,
  }: {
    supplierId: string;
    items: { product: Product; quantity: number; buyingPricePaise: number }[];
    paidAmountPaise: number;
    paymentMethod: 'CASH' | 'UPI' | 'CARD' | 'CREDIT';
    notes?: string;
  }): Promise<PurchaseBill> => {
    if (!currentShop) throw new Error('No active shop selected');
    if (items.length === 0) throw new Error('Purchase bill must have at least one product');
    const supplier = suppliers.find((s) => s.id === supplierId);
    if (!supplier) throw new Error('Please select a supplier');

    const now = Date.now();
    const purchaseId = uuid();
    const purchaseNumber = generateBillNumber(
      purchaseBills.map((pb) => ({ billNumber: pb.purchaseNumber })),
      '#PO-'
    );

    let totalAmountPaise = 0;
    const purchaseItems: PurchaseItem[] = items.map((item) => {
      const qty = Math.round(item.quantity * 1000) / 1000;
      const lineTotal = Math.round(item.buyingPricePaise * qty);
      totalAmountPaise += lineTotal;
      return {
        productId: item.product.id,
        productNameSnapshot: item.product.name,
        quantity: qty,
        unit: item.product.unit,
        buyingPricePaise: Math.round(item.buyingPricePaise),
        subtotalPaise: lineTotal,
      };
    });

    const paidAmount = paymentMethod === 'CREDIT' ? 0 : Math.min(Math.max(0, Math.round(paidAmountPaise)), totalAmountPaise);
    const pendingAmount = Math.max(0, totalAmountPaise - paidAmount);
    const paymentStatus: PurchaseBill['paymentStatus'] =
      pendingAmount === 0 ? 'PAID' : paidAmount > 0 ? 'PARTIALLY_PAID' : 'PENDING';

    const newPurchase: PurchaseBill = {
      id: purchaseId,
      shopId: currentShop.id,
      purchaseNumber,
      supplierId: supplier.id,
      supplierNameSnapshot: supplier.name,
      items: purchaseItems,
      totalAmountPaise,
      paidAmountPaise: paidAmount,
      pendingAmountPaise: pendingAmount,
      paymentMethod,
      paymentStatus,
      notes: notes?.trim() || null,
      createdAt: now,
      updatedAt: now,
    };

    const operations: SyncOperation[] = [
      {
        id: uuid(),
        entityType: 'PURCHASE_BILL',
        entityId: purchaseId,
        operationType: 'CREATE',
        payload: JSON.stringify(newPurchase),
        shopId: currentShop.id,
        createdAt: now,
      },
    ];

    // Update supplier totals & payable
    const updatedSupplier: Supplier = {
      ...supplier,
      totalPurchasePaise: supplier.totalPurchasePaise + totalAmountPaise,
      outstandingPayablePaise: supplier.outstandingPayablePaise + pendingAmount,
      updatedAt: now,
    };
    operations.push({
      id: uuid(),
      entityType: 'SUPPLIER',
      entityId: supplier.id,
      operationType: 'UPDATE',
      payload: JSON.stringify(updatedSupplier),
      shopId: currentShop.id,
      createdAt: now,
    });

    let newSupplierPayment: SupplierPayment | null = null;
    if (paidAmount > 0 && paymentMethod !== 'CREDIT') {
      newSupplierPayment = {
        id: uuid(),
        shopId: currentShop.id,
        supplierId: supplier.id,
        purchaseBillId: purchaseId,
        amountPaise: paidAmount,
        paymentMethod,
        notes: `Purchase ${purchaseNumber}`,
        createdAt: now,
      };
      operations.push({
        id: uuid(),
        entityType: 'SUPPLIER_PAYMENT',
        entityId: newSupplierPayment.id,
        operationType: 'CREATE',
        payload: JSON.stringify(newSupplierPayment),
        shopId: currentShop.id,
        createdAt: now,
      });
    }

    // Auto-restock products & update buying cost price
    const updatedProductsMap = new Map<string, Product>();
    const newMovements: StockMovement[] = [];
    items.forEach((item) => {
      const latestProd = updatedProductsMap.get(item.product.id) || products.find((p) => p.id === item.product.id) || item.product;
      const prodWithNewCost: Product = {
        ...latestProd,
        buyingPricePaise: Math.round(item.buyingPricePaise),
      };
      const { updatedProduct, movement, operations: stockOps } = buildStockAdjustmentOps(
        currentShop.id,
        prodWithNewCost,
        'RESTOCK',
        item.quantity,
        `Purchase ${purchaseNumber} (${supplier.name})`,
        now
      );
      updatedProductsMap.set(item.product.id, updatedProduct);
      newMovements.push(movement);
      operations.push(...stockOps);
    });

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, operations);
      lastMutationAtRef.current = Date.now();
      setPurchaseBills((prev) => [newPurchase, ...prev]);
      setSuppliers((prev) => prev.map((s) => (s.id === supplier.id ? updatedSupplier : s)));
      if (newSupplierPayment) {
        setSupplierPayments((prev) => [newSupplierPayment!, ...prev]);
      }
      setProducts((prev) => prev.map((p) => updatedProductsMap.get(p.id) || p));
      if (newMovements.length > 0) {
        setStockMovements((prev) => [...newMovements, ...prev]);
      }
      showToast(`Purchase ${purchaseNumber} saved & stock restocked!`, 'success');
      return newPurchase;
    } catch (err: any) {
      showToast(err.message || 'Failed to save purchase bill', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const updatePurchaseBill = async (
    purchaseId: string,
    {
      supplierId,
      items,
      paidAmountPaise,
      paymentMethod,
      notes,
    }: {
      supplierId: string;
      items: { product: Product; quantity: number; buyingPricePaise: number }[];
      paidAmountPaise: number;
      paymentMethod: 'CASH' | 'UPI' | 'CARD' | 'CREDIT';
      notes?: string;
    }
  ): Promise<PurchaseBill> => {
    if (!currentShop) throw new Error('No active shop selected');
    const oldPurchase = purchaseBills.find((pb) => pb.id === purchaseId);
    if (!oldPurchase) throw new Error('Purchase bill not found');
    if (items.length === 0) throw new Error('Purchase bill must have at least one product');
    const supplier = suppliers.find((s) => s.id === supplierId);
    if (!supplier) throw new Error('Please select a supplier');

    const now = Date.now();
    let totalAmountPaise = 0;
    const newItems: PurchaseItem[] = items.map((item) => {
      const qty = Math.round(item.quantity * 1000) / 1000;
      const lineTotal = Math.round(item.buyingPricePaise * qty);
      totalAmountPaise += lineTotal;
      return {
        productId: item.product.id,
        productNameSnapshot: item.product.name,
        quantity: qty,
        unit: item.product.unit,
        buyingPricePaise: Math.round(item.buyingPricePaise),
        subtotalPaise: lineTotal,
      };
    });

    const paidAmount = paymentMethod === 'CREDIT' ? 0 : Math.min(Math.max(0, Math.round(paidAmountPaise)), totalAmountPaise);
    const pendingAmount = Math.max(0, totalAmountPaise - paidAmount);
    const paymentStatus: PurchaseBill['paymentStatus'] =
      pendingAmount === 0 ? 'PAID' : paidAmount > 0 ? 'PARTIALLY_PAID' : 'PENDING';

    const updatedPurchase: PurchaseBill = {
      ...oldPurchase,
      supplierId: supplier.id,
      supplierNameSnapshot: supplier.name,
      items: newItems,
      totalAmountPaise,
      paidAmountPaise: paidAmount,
      pendingAmountPaise: pendingAmount,
      paymentMethod,
      paymentStatus,
      notes: notes?.trim() || null,
      updatedAt: now,
    };

    const operations: SyncOperation[] = [
      {
        id: uuid(),
        entityType: 'PURCHASE_BILL',
        entityId: purchaseId,
        operationType: 'UPDATE',
        payload: JSON.stringify(updatedPurchase),
        shopId: currentShop.id,
        createdAt: now,
      },
    ];

    // Reconcile supplier totals & payable
    const updatedSuppliersMap = new Map<string, Supplier>();
    const oldSup = suppliers.find((s) => s.id === oldPurchase.supplierId);
    if (oldSup) {
      updatedSuppliersMap.set(oldSup.id, {
        ...oldSup,
        totalPurchasePaise: Math.max(0, oldSup.totalPurchasePaise - oldPurchase.totalAmountPaise),
        outstandingPayablePaise: Math.max(0, oldSup.outstandingPayablePaise - oldPurchase.pendingAmountPaise),
        updatedAt: now,
      });
    }
    const baseTargetSup = updatedSuppliersMap.get(supplier.id) || supplier;
    updatedSuppliersMap.set(supplier.id, {
      ...baseTargetSup,
      totalPurchasePaise: baseTargetSup.totalPurchasePaise + totalAmountPaise,
      outstandingPayablePaise: baseTargetSup.outstandingPayablePaise + pendingAmount,
      updatedAt: now,
    });
    updatedSuppliersMap.forEach((sup) => {
      operations.push({
        id: uuid(),
        entityType: 'SUPPLIER',
        entityId: sup.id,
        operationType: 'UPDATE',
        payload: JSON.stringify(sup),
        shopId: currentShop.id,
        createdAt: now,
      });
    });

    // Replace supplier payments linked to this purchase bill
    supplierPayments
      .filter((sp) => sp.purchaseBillId === purchaseId)
      .forEach((sp) => {
        operations.push({
          id: uuid(),
          entityType: 'SUPPLIER_PAYMENT',
          entityId: sp.id,
          operationType: 'DELETE',
          payload: JSON.stringify(sp),
          shopId: currentShop.id,
          createdAt: now,
        });
      });

    const newPayments: SupplierPayment[] = [];
    if (paidAmount > 0 && paymentMethod !== 'CREDIT') {
      const sp: SupplierPayment = {
        id: uuid(),
        shopId: currentShop.id,
        supplierId: supplier.id,
        purchaseBillId: purchaseId,
        amountPaise: paidAmount,
        paymentMethod,
        notes: `Purchase ${oldPurchase.purchaseNumber}`,
        createdAt: oldPurchase.createdAt,
      };
      newPayments.push(sp);
      operations.push({
        id: uuid(),
        entityType: 'SUPPLIER_PAYMENT',
        entityId: sp.id,
        operationType: 'CREATE',
        payload: JSON.stringify(sp),
        shopId: currentShop.id,
        createdAt: now,
      });
    }

    // Reconcile stock delta & buying price per product
    const oldQtyByProd = new Map<string, number>();
    oldPurchase.items.forEach((it) => {
      oldQtyByProd.set(it.productId, (oldQtyByProd.get(it.productId) || 0) + (Number(it.quantity) || 0));
    });
    const newQtyByProd = new Map<string, { qty: number; buyingPricePaise: number }>();
    newItems.forEach((it) => {
      const existing = newQtyByProd.get(it.productId);
      newQtyByProd.set(it.productId, {
        qty: (existing?.qty || 0) + it.quantity,
        buyingPricePaise: it.buyingPricePaise,
      });
    });

    const allProdIds = new Set([...oldQtyByProd.keys(), ...newQtyByProd.keys()]);
    const updatedProductsMap = new Map<string, Product>();
    const newMovements: StockMovement[] = [];
    allProdIds.forEach((productId) => {
      const prod = products.find((p) => p.id === productId);
      if (!prod) return;
      const oldQty = oldQtyByProd.get(productId) || 0;
      const newEntry = newQtyByProd.get(productId);
      const newQty = newEntry?.qty || 0;
      const stockDelta = Math.round((newQty - oldQty) * 1000) / 1000;
      const prodWithPrice: Product = newEntry
        ? { ...prod, buyingPricePaise: newEntry.buyingPricePaise }
        : prod;

      if (Math.abs(stockDelta) >= 0.0001) {
        const { updatedProduct, movement, operations: stockOps } = buildStockAdjustmentOps(
          currentShop.id,
          prodWithPrice,
          'ADJUSTMENT',
          stockDelta,
          `Edited Purchase ${oldPurchase.purchaseNumber}`,
          now
        );
        updatedProductsMap.set(productId, updatedProduct);
        newMovements.push(movement);
        operations.push(...stockOps);
      } else if (newEntry && prod.buyingPricePaise !== newEntry.buyingPricePaise) {
        const updatedProd: Product = { ...prodWithPrice, updatedAt: now };
        updatedProductsMap.set(productId, updatedProd);
        operations.push({
          id: uuid(),
          entityType: 'PRODUCT',
          entityId: productId,
          operationType: 'UPDATE',
          payload: JSON.stringify(updatedProd),
          shopId: currentShop.id,
          createdAt: now,
        });
      }
    });

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, operations);
      lastMutationAtRef.current = Date.now();
      setPurchaseBills((prev) => prev.map((pb) => (pb.id === purchaseId ? updatedPurchase : pb)));
      setSuppliers((prev) => prev.map((s) => updatedSuppliersMap.get(s.id) || s));
      setSupplierPayments((prev) => [
        ...newPayments,
        ...prev.filter((sp) => sp.purchaseBillId !== purchaseId),
      ]);
      if (updatedProductsMap.size > 0) {
        setProducts((prev) => prev.map((p) => updatedProductsMap.get(p.id) || p));
      }
      if (newMovements.length > 0) {
        setStockMovements((prev) => [...newMovements, ...prev]);
      }
      showToast(`Purchase ${oldPurchase.purchaseNumber} updated & stock reconciled.`, 'success');
      return updatedPurchase;
    } catch (err: any) {
      showToast(err.message || 'Failed to update purchase bill', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const deletePurchaseBill = async (purchaseId: string): Promise<void> => {
    if (!currentShop) throw new Error('No active shop selected');
    const pb = purchaseBills.find((item) => item.id === purchaseId);
    if (!pb) throw new Error('Purchase bill not found');

    const now = Date.now();
    const operations: SyncOperation[] = [];

    // Reverse stock additions from this purchase bill
    const qtyByProd = new Map<string, number>();
    pb.items.forEach((it) => {
      qtyByProd.set(it.productId, (qtyByProd.get(it.productId) || 0) + (Number(it.quantity) || 0));
    });

    const updatedProductsMap = new Map<string, Product>();
    const newMovements: StockMovement[] = [];
    qtyByProd.forEach((qty, productId) => {
      const prod = products.find((p) => p.id === productId);
      if (!prod || qty <= 0) return;
      const { updatedProduct, movement, operations: stockOps } = buildStockAdjustmentOps(
        currentShop.id,
        prod,
        'ADJUSTMENT',
        -qty,
        `Deleted Purchase ${pb.purchaseNumber}`,
        now
      );
      updatedProductsMap.set(productId, updatedProduct);
      newMovements.push(movement);
      operations.push(...stockOps);
    });

    // Reverse supplier purchase & payable totals
    let updatedSupplier: Supplier | null = null;
    const sup = suppliers.find((s) => s.id === pb.supplierId);
    if (sup) {
      updatedSupplier = {
        ...sup,
        totalPurchasePaise: Math.max(0, sup.totalPurchasePaise - pb.totalAmountPaise),
        outstandingPayablePaise: Math.max(0, sup.outstandingPayablePaise - pb.pendingAmountPaise),
        updatedAt: now,
      };
      operations.push({
        id: uuid(),
        entityType: 'SUPPLIER',
        entityId: sup.id,
        operationType: 'UPDATE',
        payload: JSON.stringify(updatedSupplier),
        shopId: currentShop.id,
        createdAt: now,
      });
    }

    // Delete linked supplier payments and purchase bill
    supplierPayments
      .filter((sp) => sp.purchaseBillId === purchaseId)
      .forEach((sp) => {
        operations.push({
          id: uuid(),
          entityType: 'SUPPLIER_PAYMENT',
          entityId: sp.id,
          operationType: 'DELETE',
          payload: JSON.stringify(sp),
          shopId: currentShop.id,
          createdAt: now,
        });
      });

    operations.push({
      id: uuid(),
      entityType: 'PURCHASE_BILL',
      entityId: purchaseId,
      operationType: 'DELETE',
      payload: JSON.stringify(pb),
      shopId: currentShop.id,
      createdAt: now,
    });

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, operations);
      lastMutationAtRef.current = Date.now();
      setPurchaseBills((prev) => prev.filter((item) => item.id !== purchaseId));
      setSupplierPayments((prev) => prev.filter((sp) => sp.purchaseBillId !== purchaseId));
      if (updatedSupplier) {
        setSuppliers((prev) => prev.map((s) => (s.id === updatedSupplier!.id ? updatedSupplier! : s)));
      }
      if (updatedProductsMap.size > 0) {
        setProducts((prev) => prev.map((p) => updatedProductsMap.get(p.id) || p));
      }
      if (newMovements.length > 0) {
        setStockMovements((prev) => [...newMovements, ...prev]);
      }
      showToast(`Purchase ${pb.purchaseNumber} deleted & stock adjusted.`, 'info');
    } catch (err: any) {
      showToast(err.message || 'Failed to delete purchase bill', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const recordSupplierPayment = async ({
    supplierId,
    purchaseBillId,
    amountPaise,
    paymentMethod,
    notes,
  }: {
    supplierId: string;
    purchaseBillId?: string;
    amountPaise: number;
    paymentMethod: 'CASH' | 'UPI' | 'CARD';
    notes?: string;
  }): Promise<void> => {
    if (!currentShop) throw new Error('No active shop selected');
    const supplier = suppliers.find((s) => s.id === supplierId);
    if (!supplier) throw new Error('Supplier not found');
    if (amountPaise <= 0) throw new Error('Payment amount must be greater than zero');

    const now = Date.now();
    const payment: SupplierPayment = {
      id: uuid(),
      shopId: currentShop.id,
      supplierId,
      purchaseBillId: purchaseBillId || null,
      amountPaise,
      paymentMethod,
      notes: notes?.trim() || null,
      createdAt: now,
    };

    const updatedSupplier: Supplier = {
      ...supplier,
      outstandingPayablePaise: Math.max(0, supplier.outstandingPayablePaise - amountPaise),
      updatedAt: now,
    };

    const operations: SyncOperation[] = [
      {
        id: uuid(),
        entityType: 'SUPPLIER_PAYMENT',
        entityId: payment.id,
        operationType: 'CREATE',
        payload: JSON.stringify(payment),
        shopId: currentShop.id,
        createdAt: now,
      },
      {
        id: uuid(),
        entityType: 'SUPPLIER',
        entityId: supplier.id,
        operationType: 'UPDATE',
        payload: JSON.stringify(updatedSupplier),
        shopId: currentShop.id,
        createdAt: now,
      },
    ];

    let remaining = amountPaise;
    const updatedPurchasesMap = new Map<string, PurchaseBill>();
    const openPurchases = purchaseBills
      .filter((pb) => pb.supplierId === supplierId && pb.pendingAmountPaise > 0 && (!purchaseBillId || pb.id === purchaseBillId))
      .sort((a, b) => a.createdAt - b.createdAt);

    for (const pb of openPurchases) {
      if (remaining <= 0) break;
      const settleAmt = Math.min(pb.pendingAmountPaise, remaining);
      remaining -= settleAmt;
      const nextPaid = pb.paidAmountPaise + settleAmt;
      const nextPending = Math.max(0, pb.pendingAmountPaise - settleAmt);
      const nextStatus: PurchaseBill['paymentStatus'] = nextPending === 0 ? 'PAID' : 'PARTIALLY_PAID';
      const updatedPb: PurchaseBill = {
        ...pb,
        paidAmountPaise: nextPaid,
        pendingAmountPaise: nextPending,
        paymentStatus: nextStatus,
        updatedAt: now,
      };
      updatedPurchasesMap.set(pb.id, updatedPb);
      operations.push({
        id: uuid(),
        entityType: 'PURCHASE_BILL',
        entityId: pb.id,
        operationType: 'UPDATE',
        payload: JSON.stringify(updatedPb),
        shopId: currentShop.id,
        createdAt: now,
      });
    }

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, operations);
      lastMutationAtRef.current = Date.now();
      setSupplierPayments((prev) => [payment, ...prev]);
      setSuppliers((prev) => prev.map((s) => (s.id === supplierId ? updatedSupplier : s)));
      if (updatedPurchasesMap.size > 0) {
        setPurchaseBills((prev) => prev.map((pb) => updatedPurchasesMap.get(pb.id) || pb));
      }
      showToast('Supplier payment recorded.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to record supplier payment', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const createExpense = async ({
    category,
    title,
    amountPaise,
    paymentMethod,
    notes,
  }: {
    category: string;
    title: string;
    amountPaise: number;
    paymentMethod: 'CASH' | 'UPI' | 'CARD';
    notes?: string;
  }): Promise<Expense> => {
    if (!currentShop) throw new Error('No active shop selected');
    const now = Date.now();
    const expense: Expense = {
      id: uuid(),
      shopId: currentShop.id,
      category: category.trim() || 'Other',
      title: title.trim(),
      amountPaise: Math.round(amountPaise),
      paymentMethod,
      notes: notes?.trim() || null,
      createdAt: now,
      updatedAt: now,
    };

    const op: SyncOperation = {
      id: uuid(),
      entityType: 'EXPENSE',
      entityId: expense.id,
      operationType: 'CREATE',
      payload: JSON.stringify(expense),
      shopId: currentShop.id,
      createdAt: now,
    };

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, [op]);
      lastMutationAtRef.current = Date.now();
      setExpenses((prev) => [expense, ...prev]);
      showToast(`Expense "${expense.title}" recorded.`, 'success');
      return expense;
    } catch (err: any) {
      showToast(err.message || 'Failed to record expense', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const deleteExpense = async (id: string): Promise<void> => {
    if (!currentShop) throw new Error('No active shop selected');
    const target = expenses.find((e) => e.id === id);
    if (!target) return;
    const now = Date.now();
    const op: SyncOperation = {
      id: uuid(),
      entityType: 'EXPENSE',
      entityId: id,
      operationType: 'DELETE',
      payload: JSON.stringify({ ...target, deleted: true, updatedAt: now }),
      shopId: currentShop.id,
      createdAt: now,
    };

    setIsSyncing(true);
    lastMutationAtRef.current = Date.now();
    try {
      await api.pushSync(currentShop.id, [op]);
      lastMutationAtRef.current = Date.now();
      setExpenses((prev) => prev.filter((e) => e.id !== id));
      showToast('Expense removed.', 'info');
    } catch (err: any) {
      showToast(err.message || 'Failed to delete expense', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  // --- Staff Operations ---
  const addStaff = async (name: string, mobileNumber: string, password: string, permissions: string[]) => {
    if (!currentShop) throw new Error('No active shop selected');
    setIsSyncing(true);
    try {
      const res = await api.addStaff(currentShop.id, { name, mobileNumber, password, permissions });
      setStaffList((prev) => [...prev, res.staff]);
      showToast(`Staff member "${name}" added.`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to add staff', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const deleteStaff = async (staffId: string) => {
    if (!currentShop) throw new Error('No active shop selected');
    setIsSyncing(true);
    try {
      await api.deleteStaff(currentShop.id, staffId);
      setStaffList((prev) => prev.filter((s) => s.staffId !== staffId));
      showToast('Staff member removed.', 'info');
    } catch (err: any) {
      showToast(err.message || 'Failed to remove staff', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const addStaffMember = async (data: { name: string; mobileNumber: string; password: string; permissions: string[] }) => {
    return addStaff(data.name, data.mobileNumber, data.password, data.permissions);
  };

  const removeStaffMember = async (staffId: string) => {
    return deleteStaff(staffId);
  };

  const updateStaffRolePermissions = async (staffId: string, permissions: string[]) => {
    if (!currentShop) throw new Error('No active shop selected');
    setIsSyncing(true);
    try {
      await api.updateStaffPermissions(currentShop.id, staffId, permissions);
      setStaffList((prev) =>
        prev.map((s) => (s.staffId === staffId ? { ...s, permissions } : s))
      );
      showToast('Staff permissions updated.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to update permissions', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  // --- Reset All Testing Data ---
  const resetAllTestingData = async () => {
    setIsSyncing(true);
    try {
      await api.resetAllData();
      setProducts([]);
      setCategories([]);
      setCustomers([]);
      setBills([]);
      setPayments([]);
      setStockMovements([]);
      setReturns([]);
      setSuppliers([]);
      setPurchaseBills([]);
      setSupplierPayments([]);
      setExpenses([]);
      setStaffList([]);
      showToast('All testing data permanently deleted from database.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to reset testing data', 'error');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const syncData = useCallback(async () => {
    await refreshShops();
    await refreshData();
  }, [refreshShops, refreshData]);

  return (
    <AppContext.Provider
      value={{
        products,
        categories,
        customers,
        bills,
        payments,
        stockMovements,
        returns,
        suppliers,
        purchaseBills,
        supplierPayments,
        expenses,
        staffList,
        isLoading,
        isSyncing,
        lastSyncedAt,
        toasts,
        showToast,
        refreshData,
        syncData,
        createProduct,
        updateProduct,
        deleteProduct,
        updateStock,
        createCustomer,
        createBill,
        updateBill,
        deleteBill,
        processReturn,
        recordCustomerPayment,
        recordBillPayment,
        createSupplier,
        updateSupplier,
        deleteSupplier,
        createPurchaseBill,
        updatePurchaseBill,
        deletePurchaseBill,
        recordSupplierPayment,
        createExpense,
        deleteExpense,
        addStaff,
        addStaffMember,
        deleteStaff,
        removeStaffMember,
        updateStaffRolePermissions,
        resetAllTestingData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
