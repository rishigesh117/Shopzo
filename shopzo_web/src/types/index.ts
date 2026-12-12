export interface User {
  id: string;
  mobileNumber: string;
  name: string;
  role?: string;
  shopId?: string;
  createdAt?: number;
}

export interface Shop {
  id: string;
  shopCode: string;
  name: string;
  ownerId: string;
  ownerName?: string;
  ownerMobile?: string;
  address?: string | null;
  role?: 'OWNER' | 'STAFF' | string;
  permissions?: string[];
  createdAt?: number;
  updatedAt?: number;
}

export interface Category {
  id: string;
  shopId: string;
  name: string;
  createdAt: number;
  updatedAt?: number;
  deleted?: boolean;
}

export interface PriceTier {
  id?: string;
  name: string; // e.g. "100g", "250g", "500g", "1 Kg", "5 Kg"
  quantity: number; // e.g. 100, 250, 500, 1
  unit: string; // "GRAM", "KG", "ML", "LITRE", "PIECE", etc.
  pricePaise: number; // Selling price in paise (e.g. 1500 for ₹15.00)
  buyingPricePaise?: number; // Optional buying price
}

export interface Product {
  id: string;
  shopId: string;
  categoryId: string;
  name: string;
  brand?: string | null;
  barcode?: string | null;
  buyingPricePaise: number;
  sellingPricePaise: number;
  quantity: number;
  unit: string;
  minStockLevel: number;
  priceTiers?: PriceTier[];
  createdAt: number;
  updatedAt?: number;
  deleted?: boolean;
}

export interface Customer {
  id: string;
  shopId: string;
  name: string;
  mobileNumber: string;
  address?: string | null;
  totalPurchasePaise: number;
  outstandingDuePaise: number;
  createdAt: number;
  updatedAt?: number;
  deleted?: boolean;
}

export interface BillItem {
  id: string;
  shopId: string;
  billId: string;
  productId: string;
  productNameSnapshot: string;
  productName?: string;
  quantity: number;
  unit: string;
  sellingPricePaise: number;
  unitPrice?: number;
  buyingPricePaise: number;
  subtotalPaise: number;
  total?: number;
  tierName?: string;
}

export interface Bill {
  id: string;
  shopId: string;
  billNumber: string;
  customerId?: string | null;
  customerNameSnapshot: string;
  customerName?: string;
  customerMobileSnapshot: string;
  customerPhone?: string;
  subtotalPaise: number;
  discountPaise?: number;
  roundOffPaise?: number;
  grandTotalPaise: number;
  totalAmount?: number;
  paidAmountPaise: number;
  paidAmount?: number;
  receivedAmountPaise?: number;
  changeReturnedPaise?: number;
  pendingAmountPaise: number;
  paymentMethod?: string;
  splitPayments?: { method: 'CASH' | 'UPI' | 'CARD'; amountPaise: number }[];
  paymentStatus: 'PAID' | 'PARTIALLY_PAID' | 'PENDING';
  items?: BillItem[];
  createdAt: number;
  updatedAt?: number;
}

export interface Payment {
  id: string;
  shopId: string;
  billId?: string | null;
  customerId?: string | null;
  amountPaise: number;
  paymentMethod: 'CASH' | 'UPI' | 'CARD' | 'CREDIT';
  createdAt: number;
}

export interface StockMovement {
  id: string;
  shopId: string;
  productId: string;
  type: 'RESTOCK' | 'ADJUSTMENT' | 'SALE' | 'RETURN' | string;
  quantity: number;
  reason?: string | null;
  notes?: string | null;
  createdAt: number;
}

export interface ReturnRecord {
  id: string;
  shopId: string;
  billId: string;
  billItemId: string;
  productId: string;
  quantityReturned: number;
  refundAmountPaise: number;
  stockRestored: boolean;
  reason?: string | null;
  createdAt: number;
}

export interface Supplier {
  id: string;
  shopId: string;
  name: string;
  mobileNumber: string;
  address?: string | null;
  totalPurchasePaise: number;
  outstandingPayablePaise: number;
  createdAt: number;
  updatedAt?: number;
  deleted?: boolean;
}

export interface PurchaseItem {
  productId: string;
  productNameSnapshot: string;
  quantity: number;
  unit: string;
  buyingPricePaise: number;
  subtotalPaise: number;
}

export interface PurchaseBill {
  id: string;
  shopId: string;
  purchaseNumber: string;
  supplierId: string;
  supplierNameSnapshot: string;
  items: PurchaseItem[];
  totalAmountPaise: number;
  paidAmountPaise: number;
  pendingAmountPaise: number;
  paymentMethod: 'CASH' | 'UPI' | 'CARD' | 'CREDIT' | string;
  paymentStatus: 'PAID' | 'PARTIALLY_PAID' | 'PENDING';
  notes?: string | null;
  createdAt: number;
  updatedAt?: number;
}

export interface SupplierPayment {
  id: string;
  shopId: string;
  supplierId: string;
  purchaseBillId?: string | null;
  amountPaise: number;
  paymentMethod: 'CASH' | 'UPI' | 'CARD';
  notes?: string | null;
  createdAt: number;
}

export interface Expense {
  id: string;
  shopId: string;
  category: string;
  title: string;
  amountPaise: number;
  paymentMethod: 'CASH' | 'UPI' | 'CARD';
  notes?: string | null;
  createdAt: number;
  updatedAt?: number;
  deleted?: boolean;
}

export interface Staff {
  staffId: string;
  userId: string;
  name: string;
  mobileNumber: string;
  role: 'OWNER' | 'STAFF';
  permissions: string[];
  loginCount?: number;
  lastLoginAt?: number | null;
}

export interface PlatformLoginUser {
  id: string;
  name: string;
  mobileNumber: string;
  roles: string[];
  shopNames: string[];
  loginCount: number;
  lastLoginAt: number | null;
  createdAt: number;
}

export interface PlatformLoginEvent {
  id: string;
  userId: string;
  mobileNumber: string;
  name: string;
  roleSummary: string;
  shopCount: number;
  source: string;
  createdAt: number;
}

export interface PlatformLoginStats {
  storageMode: 'POSTGRESQL' | 'IN_MEMORY_FALLBACK';
  summary: {
    totalUsers: number;
    totalOwners: number;
    totalStaff: number;
    totalShops: number;
    totalLogins: number;
    activeTodayUsers: number;
    loginsToday: number;
  };
  users: PlatformLoginUser[];
  recentLogins: PlatformLoginEvent[];
}

export interface SyncOperation {
  id: string;
  entityType:
    | 'PRODUCT'
    | 'CATEGORY'
    | 'CUSTOMER'
    | 'BILL'
    | 'BILL_ITEM'
    | 'PAYMENT'
    | 'RETURN'
    | 'STOCK_MOVEMENT'
    | 'SUPPLIER'
    | 'PURCHASE_BILL'
    | 'SUPPLIER_PAYMENT'
    | 'EXPENSE';
  entityId: string;
  operationType: 'CREATE' | 'UPDATE' | 'DELETE';
  payload: string;
  shopId: string;
  createdAt: number;
}

export interface CartItem {
  product: Product;
  quantity: number;
  unit?: string;
  unitPricePaise: number;
  subtotalPaise: number;
  isCustomPrice?: boolean;
  selectedTier?: PriceTier;
}
