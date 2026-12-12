import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatMoney, formatDate, parseMoneyToPaise } from '../utils/format';
import {
  Truck, Plus, Search, IndianRupee, X, FileText, Users, Phone, MapPin, Check, Trash2, Wallet, Pencil
} from 'lucide-react';
import type { Product, PurchaseBill, Supplier } from '../types';

interface DraftPurchaseItem {
  product: Product;
  quantityStr: string;
  buyingPriceStr: string;
}

export const PurchasesPage: React.FC = () => {
  const {
    suppliers,
    purchaseBills,
    supplierPayments,
    products,
    createSupplier,
    updateSupplier,
    deleteSupplier,
    createPurchaseBill,
    updatePurchaseBill,
    deletePurchaseBill,
    recordSupplierPayment,
  } = useApp();

  const [subTab, setSubTab] = useState<'BILLS' | 'SUPPLIERS'>('BILLS');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PAID' | 'PARTIALLY_PAID' | 'PENDING'>('ALL');

  // Add / Edit Supplier modal
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [supName, setSupName] = useState('');
  const [supMobile, setSupMobile] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supError, setSupError] = useState('');
  const [isSavingSupplier, setIsSavingSupplier] = useState(false);

  // New / Edit Purchase Bill modal
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<PurchaseBill | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [draftItems, setDraftItems] = useState<DraftPurchaseItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'CREDIT'>('CASH');
  const [paidAmountStr, setPaidAmountStr] = useState('');
  const [purchaseNotes, setPurchaseNotes] = useState('');
  const [purchaseError, setPurchaseError] = useState('');
  const [isSavingPurchase, setIsSavingPurchase] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<
    { type: 'SUPPLIER'; item: Supplier } | { type: 'PURCHASE'; item: PurchaseBill } | null
  >(null);
  const [deleteError, setDeleteError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  // Pay Due modal
  const [payDueTarget, setPayDueTarget] = useState<{
    supplier: Supplier;
    purchaseBill?: PurchaseBill;
  } | null>(null);
  const [duePayAmountStr, setDuePayAmountStr] = useState('');
  const [duePayMethod, setDuePayMethod] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [duePayNotes, setDuePayNotes] = useState('');
  const [duePayError, setDuePayError] = useState('');
  const [isSavingDuePay, setIsSavingDuePay] = useState(false);

  // KPI metrics
  const totalPurchasesPaise = useMemo(
    () => purchaseBills.reduce((sum, b) => sum + b.totalAmountPaise, 0),
    [purchaseBills]
  );

  const totalPayablesPaise = useMemo(
    () => suppliers.reduce((sum, s) => sum + Math.max(0, s.outstandingPayablePaise || 0), 0),
    [suppliers]
  );

  const filteredBills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return purchaseBills
      .filter((b) => {
        if (statusFilter !== 'ALL' && b.paymentStatus !== statusFilter) return false;
        if (!q) return true;
        return (
          b.purchaseNumber.toLowerCase().includes(q) ||
          b.supplierNameSnapshot.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [purchaseBills, searchQuery, statusFilter]);

  const filteredSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return suppliers
      .filter((s) => {
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.mobileNumber.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.outstandingPayablePaise - a.outstandingPayablePaise || a.name.localeCompare(b.name));
  }, [suppliers, searchQuery]);

  const searchableProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [products, productSearch]);

  const draftTotalPaise = useMemo(() => {
    return draftItems.reduce((sum, item) => {
      const unitCostPaise = parseMoneyToPaise(item.buyingPriceStr);
      const qty = parseFloat(item.quantityStr) || 0;
      return sum + Math.round(unitCostPaise * qty);
    }, 0);
  }, [draftItems]);

  const handleOpenSupplierModal = (supplier?: Supplier) => {
    setEditingSupplier(supplier || null);
    setSupName(supplier?.name || '');
    setSupMobile(supplier?.mobileNumber || '');
    setSupAddress(supplier?.address || '');
    setSupError('');
    setShowSupplierModal(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupError('');
    if (!supName.trim()) {
      setSupError('Supplier name is required.');
      return;
    }
    const cleanMobile = supMobile.replace(/\D/g, '');
    if (cleanMobile.length > 0 && cleanMobile.length !== 10) {
      setSupError('Please enter a valid 10-digit mobile number or leave it blank.');
      return;
    }
    setIsSavingSupplier(true);
    try {
      if (editingSupplier) {
        await updateSupplier(editingSupplier.id, {
          name: supName.trim(),
          mobileNumber: cleanMobile,
          address: supAddress.trim() || undefined,
        });
      } else {
        const created = await createSupplier(supName.trim(), cleanMobile, supAddress.trim() || undefined);
        if (showPurchaseModal) {
          setSelectedSupplierId(created.id);
        }
      }
      setShowSupplierModal(false);
      setEditingSupplier(null);
    } catch (err: any) {
      setSupError(err?.message || 'Failed to save supplier');
    } finally {
      setIsSavingSupplier(false);
    }
  };

  const handleOpenPurchaseModal = (purchase?: PurchaseBill) => {
    if (purchase) {
      setEditingPurchase(purchase);
      setSelectedSupplierId(purchase.supplierId);
      setProductSearch('');
      setDraftItems(
        purchase.items
          .map((it) => {
            const prod = products.find((p) => p.id === it.productId);
            if (!prod) return null;
            return {
              product: prod,
              quantityStr: String(it.quantity),
              buyingPriceStr: ((Number(it.buyingPricePaise) || 0) / 100).toFixed(2),
            };
          })
          .filter(Boolean) as DraftPurchaseItem[]
      );
      const pm = (purchase.paymentMethod || 'CASH').toUpperCase();
      setPaymentMethod(pm === 'UPI' || pm === 'CARD' || pm === 'CREDIT' ? pm : 'CASH');
      setPaidAmountStr(((Number(purchase.paidAmountPaise) || 0) / 100).toFixed(2));
      setPurchaseNotes(purchase.notes || '');
    } else {
      setEditingPurchase(null);
      setSelectedSupplierId(suppliers[0]?.id || '');
      setProductSearch('');
      setDraftItems([]);
      setPaymentMethod('CASH');
      setPaidAmountStr('');
      setPurchaseNotes('');
    }
    setPurchaseError('');
    setShowPurchaseModal(true);
  };

  const handleAddDraftProduct = (product: Product) => {
    setDraftItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        const nextQty = Number(((parseFloat(existing.quantityStr) || 0) + 1).toFixed(3));
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantityStr: String(nextQty) } : i
        );
      }
      const defaultPrice = ((product.buyingPricePaise || 0) / 100).toFixed(2);
      return [...prev, { product, quantityStr: '1', buyingPriceStr: defaultPrice }];
    });
    setProductSearch('');
  };

  const handleUpdateDraftItem = (productId: string, patch: Partial<DraftPurchaseItem>) => {
    setDraftItems((prev) =>
      prev.map((i) => (i.product.id === productId ? { ...i, ...patch } : i))
    );
  };

  const handleRemoveDraftItem = (productId: string) => {
    setDraftItems((prev) => prev.filter((i) => i.product.id !== productId));
  };

  const handleSavePurchaseBill = async (e: React.FormEvent) => {
    e.preventDefault();
    setPurchaseError('');
    if (!selectedSupplierId) {
      setPurchaseError('Please select a supplier first.');
      return;
    }
    if (draftItems.length === 0) {
      setPurchaseError('Add at least one product to the purchase bill.');
      return;
    }
    for (const item of draftItems) {
      const q = parseFloat(item.quantityStr);
      if (isNaN(q) || q <= 0) {
        setPurchaseError(`Enter a valid quantity for ${item.product.name}.`);
        return;
      }
      if (parseMoneyToPaise(item.buyingPriceStr) < 0) {
        setPurchaseError(`Enter a valid cost price for ${item.product.name}.`);
        return;
      }
    }

    const paidPaise =
      paymentMethod === 'CREDIT'
        ? 0
        : paidAmountStr.trim() === ''
        ? draftTotalPaise
        : Math.min(draftTotalPaise, Math.max(0, parseMoneyToPaise(paidAmountStr)));

    const payload = {
      supplierId: selectedSupplierId,
      items: draftItems.map((i) => ({
        product: i.product,
        quantity: parseFloat(i.quantityStr) || 0,
        buyingPricePaise: parseMoneyToPaise(i.buyingPriceStr),
      })),
      paidAmountPaise: paidPaise,
      paymentMethod,
      notes: purchaseNotes.trim() || undefined,
    };

    setIsSavingPurchase(true);
    try {
      if (editingPurchase) {
        await updatePurchaseBill(editingPurchase.id, payload);
      } else {
        await createPurchaseBill(payload);
      }
      setShowPurchaseModal(false);
      setEditingPurchase(null);
    } catch (err: any) {
      setPurchaseError(err?.message || 'Failed to save purchase bill');
    } finally {
      setIsSavingPurchase(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError('');
    setIsDeleting(true);
    try {
      if (deleteTarget.type === 'SUPPLIER') {
        await deleteSupplier(deleteTarget.item.id);
      } else {
        await deletePurchaseBill(deleteTarget.item.id);
      }
      setDeleteTarget(null);
    } catch (err: any) {
      setDeleteError(err?.message || 'Failed to delete');
    } finally {
      setIsDeleting(false);
    }
  };

  const openPayDueModal = (supplier: Supplier, purchaseBill?: PurchaseBill) => {
    const defaultDue = purchaseBill ? purchaseBill.pendingAmountPaise : supplier.outstandingPayablePaise;
    setPayDueTarget({ supplier, purchaseBill });
    setDuePayAmountStr((Math.max(0, defaultDue) / 100).toFixed(2));
    setDuePayMethod('CASH');
    setDuePayNotes('');
    setDuePayError('');
  };

  const handleSaveDuePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payDueTarget) return;
    setDuePayError('');
    const amountPaise = parseMoneyToPaise(duePayAmountStr);
    if (amountPaise <= 0) {
      setDuePayError('Payment amount must be greater than ₹0.');
      return;
    }
    const maxAllowed = payDueTarget.purchaseBill
      ? payDueTarget.purchaseBill.pendingAmountPaise
      : payDueTarget.supplier.outstandingPayablePaise;
    if (maxAllowed > 0 && amountPaise > maxAllowed) {
      setDuePayError(`Amount cannot exceed due balance (${formatMoney(maxAllowed)}).`);
      return;
    }

    setIsSavingDuePay(true);
    try {
      await recordSupplierPayment({
        supplierId: payDueTarget.supplier.id,
        purchaseBillId: payDueTarget.purchaseBill?.id,
        amountPaise,
        paymentMethod: duePayMethod,
        notes: duePayNotes.trim() || undefined,
      });
      setPayDueTarget(null);
    } catch (err: any) {
      setDuePayError(err?.message || 'Failed to record supplier payment');
    } finally {
      setIsSavingDuePay(false);
    }
  };

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--text-main)' }}>
            Suppliers & Purchase Bills
          </h1>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            Record stock purchases (auto-updates inventory & cost price) and settle supplier dues.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button className="btn btn-outline" onClick={() => handleOpenSupplierModal()}>
            <Plus size={16} /> Add Supplier
          </button>
          <button className="btn btn-primary" onClick={() => handleOpenPurchaseModal()}>
            <Truck size={16} /> New Purchase Bill
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.12)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Users size={20} />
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Suppliers</div>
              <div style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--text-main)' }}>{suppliers.length}</div>
            </div>
          </div>
          <div style={{ marginTop: '10px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {suppliers.filter((s) => s.outstandingPayablePaise > 0).length} with pending dues
          </div>
        </div>

        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.12)', color: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <FileText size={20} />
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Total Purchases</div>
              <div style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--text-main)' }}>{formatMoney(totalPurchasesPaise)}</div>
            </div>
          </div>
          <div style={{ marginTop: '10px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {purchaseBills.length} purchase bills recorded
          </div>
        </div>

        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: totalPayablesPaise > 0 ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.12)', color: totalPayablesPaise > 0 ? 'var(--danger)' : 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <IndianRupee size={20} />
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Payables (To Pay)</div>
              <div style={{ fontSize: '1.45rem', fontWeight: 800, color: totalPayablesPaise > 0 ? 'var(--danger)' : 'var(--success)' }}>
                {formatMoney(totalPayablesPaise)}
              </div>
            </div>
          </div>
          <div style={{ marginTop: '10px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {supplierPayments.length} supplier payouts logged
          </div>
        </div>
      </div>

      {/* Sub-tabs & Search */}
      <div className="card" style={{ padding: '16px 20px', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            className={`btn btn-sm ${subTab === 'BILLS' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setSubTab('BILLS')}
          >
            <FileText size={15} /> Purchase Bills ({purchaseBills.length})
          </button>
          <button
            className={`btn btn-sm ${subTab === 'SUPPLIERS' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setSubTab('SUPPLIERS')}
          >
            <Users size={15} /> Suppliers ({suppliers.length})
          </button>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', flex: 1, justifyContent: 'flex-end' }}>
          <div style={{ position: 'relative', minWidth: '220px', maxWidth: '320px', flex: 1 }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              className="form-input"
              placeholder={subTab === 'BILLS' ? 'Search PO # or supplier...' : 'Search supplier name or phone...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: '36px' }}
            />
          </div>

          {subTab === 'BILLS' && (
            <select
              className="form-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              style={{ width: 'auto', minWidth: '140px' }}
            >
              <option value="ALL">All Statuses</option>
              <option value="PAID">Paid</option>
              <option value="PARTIALLY_PAID">Partial</option>
              <option value="PENDING">Pending</option>
            </select>
          )}
        </div>
      </div>

      {/* Purchase Bills Table */}
      {subTab === 'BILLS' ? (
        filteredBills.length === 0 ? (
          <div className="card" style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <Truck size={36} style={{ margin: '0 auto 10px', opacity: 0.4 }} />
            <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>No purchase bills yet</div>
            <div style={{ fontSize: '0.85rem', marginTop: '4px' }}>
              Click "New Purchase Bill" to record stock received from a supplier.
            </div>
          </div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>PO # & Date</th>
                  <th>Supplier</th>
                  <th>Items</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                  <th style={{ textAlign: 'right' }}>Paid</th>
                  <th style={{ textAlign: 'right' }}>Due</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredBills.map((bill) => {
                  const supplier = suppliers.find((s) => s.id === bill.supplierId);
                  return (
                    <tr key={bill.id}>
                      <td>
                        <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{bill.purchaseNumber}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{formatDate(bill.createdAt)}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{bill.supplierNameSnapshot}</div>
                        {bill.notes && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{bill.notes}</div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                          {bill.items.map((it) => `${it.productNameSnapshot} (${it.quantity} ${it.unit})`).join(', ')}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatMoney(bill.totalAmountPaise)}</td>
                      <td style={{ textAlign: 'right', color: 'var(--success)', fontWeight: 600 }}>
                        {formatMoney(bill.paidAmountPaise)}
                      </td>
                      <td style={{ textAlign: 'right', color: bill.pendingAmountPaise > 0 ? 'var(--danger)' : 'var(--text-muted)', fontWeight: 700 }}>
                        {formatMoney(bill.pendingAmountPaise)}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            bill.paymentStatus === 'PAID'
                              ? 'badge-success'
                              : bill.paymentStatus === 'PARTIALLY_PAID'
                              ? 'badge-warning'
                              : 'badge-danger'
                          }`}
                        >
                          {bill.paymentStatus === 'PARTIALLY_PAID' ? 'PARTIAL' : bill.paymentStatus}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', alignItems: 'center' }}>
                          {bill.pendingAmountPaise > 0 && supplier && (
                            <button
                              className="btn btn-sm btn-primary"
                              onClick={() => openPayDueModal(supplier, bill)}
                            >
                              <Wallet size={14} /> Pay Due
                            </button>
                          )}
                          <button
                            className="btn btn-outline btn-sm btn-icon"
                            title="Edit Purchase Bill"
                            onClick={() => handleOpenPurchaseModal(bill)}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            className="btn btn-outline btn-sm btn-icon"
                            title="Delete Purchase Bill"
                            style={{ color: 'var(--danger)' }}
                            onClick={() => { setDeleteError(''); setDeleteTarget({ type: 'PURCHASE', item: bill }); }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : (
        /* Suppliers List */
        filteredSuppliers.length === 0 ? (
          <div className="card" style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <Users size={36} style={{ margin: '0 auto 10px', opacity: 0.4 }} />
            <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>No suppliers added yet</div>
            <div style={{ fontSize: '0.85rem', marginTop: '4px' }}>
              Add your wholesalers and distributors to track purchases and payables.
            </div>
          </div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Contact</th>
                  <th style={{ textAlign: 'right' }}>Total Purchased</th>
                  <th style={{ textAlign: 'right' }}>Paid</th>
                  <th style={{ textAlign: 'right' }}>Balance Due</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredSuppliers.map((sup) => (
                  <tr key={sup.id}>
                    <td>
                      <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{sup.name}</div>
                      {sup.address && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                          <MapPin size={12} /> {sup.address}
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-muted)' }}>
                        <Phone size={13} /> {sup.mobileNumber || '—'}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatMoney(sup.totalPurchasePaise)}</td>
                    <td style={{ textAlign: 'right', color: 'var(--success)', fontWeight: 600 }}>
                      {formatMoney(Math.max(0, sup.totalPurchasePaise - sup.outstandingPayablePaise))}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: sup.outstandingPayablePaise > 0 ? 'var(--danger)' : 'var(--success)' }}>
                      {formatMoney(sup.outstandingPayablePaise)}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', alignItems: 'center' }}>
                        {sup.outstandingPayablePaise > 0 && (
                          <button className="btn btn-sm btn-primary" onClick={() => openPayDueModal(sup)}>
                            <Wallet size={14} /> Pay Due
                          </button>
                        )}
                        <button
                          className="btn btn-outline btn-sm btn-icon"
                          title="Edit Supplier"
                          onClick={() => handleOpenSupplierModal(sup)}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          className="btn btn-outline btn-sm btn-icon"
                          title="Delete Supplier"
                          style={{ color: 'var(--danger)' }}
                          onClick={() => { setDeleteError(''); setDeleteTarget({ type: 'SUPPLIER', item: sup }); }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* New / Edit Purchase Bill Modal */}
      {showPurchaseModal && (
        <div className="modal-overlay" onClick={() => setShowPurchaseModal(false)}>
          <div className="modal-content" style={{ maxWidth: '720px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: '1px solid var(--surface-border)' }}>
              <div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                  {editingPurchase ? `Edit Purchase Bill ${editingPurchase.purchaseNumber}` : 'Record Stock Purchase Bill'}
                </h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {editingPurchase
                    ? 'Updates inventory quantities, cost price, and supplier balance automatically.'
                    : 'Adds purchased quantities to Inventory and updates Cost Price automatically.'}
                </p>
              </div>
              <button type="button" className="btn btn-outline btn-sm btn-icon" onClick={() => setShowPurchaseModal(false)}><X size={18} /></button>
            </div>

            <form onSubmit={handleSavePurchaseBill} style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div className="form-group" style={{ flex: 1, minWidth: '220px', marginBottom: 0 }}>
                  <label className="form-label">Supplier *</label>
                  <select
                    className="form-select"
                    value={selectedSupplierId}
                    onChange={(e) => setSelectedSupplierId(e.target.value)}
                  >
                    <option value="">-- Select Supplier --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} {s.mobileNumber ? `(${s.mobileNumber})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="button" className="btn btn-outline" style={{ height: '42px' }} onClick={() => handleOpenSupplierModal()}>
                  <Plus size={15} /> Quick Add Supplier
                </button>
              </div>

              {/* Product Picker */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Add Products to Purchase</label>
                <div style={{ position: 'relative' }}>
                  <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Type product name, brand, or barcode to add..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    style={{ paddingLeft: '36px' }}
                  />
                </div>
                {(productSearch.trim() !== '' || draftItems.length === 0) && searchableProducts.length > 0 && (
                  <div style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {searchableProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => handleAddDraftProduct(p)}
                        style={{ fontSize: '0.78rem' }}
                      >
                        <Plus size={13} /> {p.name} ({p.quantity} {p.unit})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Draft Items Table */}
              {draftItems.length > 0 && (
                <div className="table-wrapper">
                  <table>
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th style={{ width: '120px' }}>Qty Purchased</th>
                        <th style={{ width: '130px' }}>Unit Cost (₹)</th>
                        <th style={{ textAlign: 'right' }}>Line Total</th>
                        <th style={{ width: '44px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {draftItems.map((item) => {
                        const qty = parseFloat(item.quantityStr) || 0;
                        const linePaise = Math.round(parseMoneyToPaise(item.buyingPriceStr) * qty);
                        return (
                          <tr key={item.product.id}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{item.product.name}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                Current stock: {item.product.quantity} {item.product.unit}
                              </div>
                            </td>
                            <td>
                              <input
                                type="number"
                                step="any"
                                min="0.001"
                                className="form-input"
                                value={item.quantityStr}
                                onChange={(e) =>
                                  handleUpdateDraftItem(item.product.id, { quantityStr: e.target.value })
                                }
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="form-input"
                                value={item.buyingPriceStr}
                                onChange={(e) =>
                                  handleUpdateDraftItem(item.product.id, { buyingPriceStr: e.target.value })
                                }
                              />
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatMoney(linePaise)}</td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-icon"
                                style={{ color: 'var(--danger)' }}
                                onClick={() => handleRemoveDraftItem(item.product.id)}
                              >
                                <Trash2 size={15} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Payment Summary */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '14px', padding: '16px', borderRadius: 'var(--radius-md)', background: 'var(--surface-raised)', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>Bill Total</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--primary)', marginTop: '2px' }}>{formatMoney(draftTotalPaise)}</div>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Payment Mode</label>
                  <select
                    className="form-select"
                    value={paymentMethod}
                    onChange={(e) => {
                      const mode = e.target.value as 'CASH' | 'UPI' | 'CARD' | 'CREDIT';
                      setPaymentMethod(mode);
                      if (mode === 'CREDIT') {
                        setPaidAmountStr('0');
                      } else {
                        setPaidAmountStr((draftTotalPaise / 100).toFixed(2));
                      }
                    }}
                  >
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">Card / Bank</option>
                    <option value="CREDIT">Credit (Pay Later)</option>
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Paid Now (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={paymentMethod === 'CREDIT'}
                    className="form-input"
                    placeholder={(draftTotalPaise / 100).toFixed(2)}
                    value={paymentMethod === 'CREDIT' ? '0.00' : paidAmountStr}
                    onChange={(e) => setPaidAmountStr(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Invoice / Reference Notes (Optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Supplier invoice number or remarks..."
                  value={purchaseNotes}
                  onChange={(e) => setPurchaseNotes(e.target.value)}
                />
              </div>

              {purchaseError && (
                <div style={{ padding: '10px 14px', background: 'var(--danger-light)', color: 'var(--danger-dark)', borderRadius: 'var(--radius-md)', fontSize: '0.85rem' }}>
                  {purchaseError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowPurchaseModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSavingPurchase}>
                  <Check size={16} /> {isSavingPurchase ? 'Saving...' : `Save Purchase (${formatMoney(draftTotalPaise)})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Supplier Modal (higher z-index so Quick Add Supplier opens in front of Purchase Bill modal) */}
      {showSupplierModal && (
        <div className="modal-overlay" style={{ zIndex: 120 }} onClick={() => setShowSupplierModal(false)}>
          <div className="modal-content" style={{ maxWidth: '460px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: '1px solid var(--surface-border)' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                {editingSupplier ? 'Edit Supplier' : 'Add New Supplier'}
              </h3>
              <button type="button" className="btn btn-outline btn-sm btn-icon" onClick={() => setShowSupplierModal(false)}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveSupplier} style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Supplier / Distributor Name *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g., Sri Lakshmi Traders"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Mobile Number (10 digits, Optional)</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  className="form-input"
                  placeholder="e.g., 9876543210"
                  value={supMobile}
                  onChange={(e) => setSupMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Address / City (Optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Market street, Chennai"
                  value={supAddress}
                  onChange={(e) => setSupAddress(e.target.value)}
                />
              </div>

              {supError && (
                <div style={{ padding: '10px 14px', background: 'var(--danger-light)', color: 'var(--danger-dark)', borderRadius: 'var(--radius-md)', fontSize: '0.85rem' }}>
                  {supError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowSupplierModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSavingSupplier}>
                  <Check size={16} /> {isSavingSupplier ? 'Saving...' : 'Save Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="modal-overlay" style={{ zIndex: 130 }} onClick={() => setDeleteTarget(null)}>
          <div className="modal-content" style={{ maxWidth: '440px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: '1px solid var(--surface-border)' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--danger)' }}>
                {deleteTarget.type === 'SUPPLIER' ? 'Delete Supplier?' : `Delete Purchase ${deleteTarget.item.purchaseNumber}?`}
              </h3>
              <button type="button" className="btn btn-outline btn-sm btn-icon" onClick={() => setDeleteTarget(null)}>
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-main)' }}>
                {deleteTarget.type === 'SUPPLIER'
                  ? `Are you sure you want to remove "${deleteTarget.item.name}" from your suppliers list?`
                  : `This will permanently remove Purchase ${deleteTarget.item.purchaseNumber}, deduct its purchased stock back from inventory, and adjust ${deleteTarget.item.supplierNameSnapshot}'s balance.`}
              </p>

              {deleteError && (
                <div style={{ padding: '10px 14px', background: 'var(--danger-light)', color: 'var(--danger-dark)', borderRadius: 'var(--radius-md)', fontSize: '0.85rem' }}>
                  {deleteError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setDeleteTarget(null)}>
                  Cancel
                </button>
                <button type="button" className="btn btn-danger" disabled={isDeleting} onClick={handleConfirmDelete}>
                  <Trash2 size={15} /> {isDeleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pay Supplier Due Modal */}
      {payDueTarget && (
        <div className="modal-overlay" onClick={() => setPayDueTarget(null)}>
          <div className="modal-content" style={{ maxWidth: '460px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: '1px solid var(--surface-border)' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Pay Supplier Due</h3>
              <button type="button" className="btn btn-outline btn-sm btn-icon" onClick={() => setPayDueTarget(null)}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveDuePayment} style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ padding: '14px', borderRadius: 'var(--radius-md)', background: 'var(--surface-raised)' }}>
                <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{payDueTarget.supplier.name}</div>
                {payDueTarget.purchaseBill ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    PO {payDueTarget.purchaseBill.purchaseNumber} • Balance Due:{' '}
                    <strong style={{ color: 'var(--danger)' }}>{formatMoney(payDueTarget.purchaseBill.pendingAmountPaise)}</strong>
                  </div>
                ) : (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    Total Balance Due:{' '}
                    <strong style={{ color: 'var(--danger)' }}>{formatMoney(payDueTarget.supplier.outstandingPayablePaise)}</strong>
                  </div>
                )}
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Amount Paying (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="form-input"
                  value={duePayAmountStr}
                  onChange={(e) => setDuePayAmountStr(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Payment Method</label>
                <select
                  className="form-select"
                  value={duePayMethod}
                  onChange={(e) => setDuePayMethod(e.target.value as 'CASH' | 'UPI' | 'CARD')}
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card / Bank</option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Notes (Optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="UTR or cash receipt note..."
                  value={duePayNotes}
                  onChange={(e) => setDuePayNotes(e.target.value)}
                />
              </div>

              {duePayError && (
                <div style={{ padding: '10px 14px', background: 'var(--danger-light)', color: 'var(--danger-dark)', borderRadius: 'var(--radius-md)', fontSize: '0.85rem' }}>
                  {duePayError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setPayDueTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSavingDuePay}>
                  <Check size={16} /> {isSavingDuePay ? 'Recording...' : 'Record Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
