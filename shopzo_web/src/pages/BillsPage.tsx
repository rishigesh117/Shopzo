import React, { useState, useMemo } from 'react';
import { 
  Receipt, 
  Search, 
  Eye, 
  Download, 
  CreditCard, 
  IndianRupee,
  RotateCcw,
  Pencil,
  Trash2,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { Bill } from '../types';
import { formatMoney, formatDate, normalizePaymentMethod } from '../utils/format';
import { ReceiptModal } from '../components/ReceiptModal';
import { ReturnModal } from '../components/ReturnModal';
import { PaymentModal } from '../components/PaymentModal';
import { EditBillModal } from '../components/EditBillModal';

export const BillsPage: React.FC = () => {
  const { bills, returns, products, recordBillPayment, deleteBill } = useApp();
  const { hasPermission } = useAuth();
  const canProcessReturn = hasPermission('BILLING_CREATE');
  const canCollectPayment = hasPermission(['PAYMENTS_RECORD', 'CUSTOMERS_MANAGE', 'BILLING_CREATE']);
  const [activeSubTab, setActiveSubTab] = useState<'INVOICES' | 'RETURNS'>('INVOICES');
  const [searchTerm, setSearchTerm] = useState('');
  const [methodFilter, setMethodFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [viewingBill, setViewingBill] = useState<Bill | null>(null);
  const [returningBill, setReturningBill] = useState<Bill | null>(null);
  const [payingBill, setPayingBill] = useState<Bill | null>(null);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [deletingBill, setDeletingBill] = useState<Bill | null>(null);
  const [isDeletingBill, setIsDeletingBill] = useState(false);

  const returnsByBillId = useMemo(() => {
    const map = new Map<string, number>();
    returns.forEach((r) => {
      map.set(r.billId, (map.get(r.billId) || 0) + r.refundAmountPaise);
    });
    return map;
  }, [returns]);

  const totalRefundedPaise = useMemo(() => {
    return returns.reduce((acc, r) => acc + r.refundAmountPaise, 0);
  }, [returns]);

  // Filter bills
  const filteredBills = useMemo(() => {
    return bills.filter((bill) => {
      const custName = bill.customerNameSnapshot || bill.customerName || '';
      const custPhone = bill.customerMobileSnapshot || bill.customerPhone || '';
      const normalizedMethod = normalizePaymentMethod(bill.paymentMethod);
      const status = (bill.paymentStatus || 'PAID').toUpperCase();

      // Search matching
      const matchesSearch = 
        bill.billNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
        custName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        custPhone.includes(searchTerm);

      // Method matching (supports both 'CREDIT' and 'KHATA' under KHATA filter)
      const matchesMethod = 
        methodFilter === 'ALL' || 
        normalizedMethod === methodFilter.toUpperCase();

      // Status matching
      const matchesStatus = 
        statusFilter === 'ALL' || 
        (statusFilter === 'PARTIAL' ? status === 'PARTIALLY_PAID' :
         statusFilter === 'UNPAID' ? status === 'PENDING' :
         status === statusFilter.toUpperCase());

      return matchesSearch && matchesMethod && matchesStatus;
    }).sort((a, b) => b.createdAt - a.createdAt);
  }, [bills, searchTerm, methodFilter, statusFilter]);

  // Aggregate stats
  const totalRevenue = useMemo(() => {
    return bills.reduce((acc, b) => acc + (Number(b.grandTotalPaise ?? b.totalAmount) || 0), 0);
  }, [bills]);

  const totalCreditDue = useMemo(() => {
    return bills.reduce((acc, b) => {
      const total = Number(b.grandTotalPaise ?? b.totalAmount) || 0;
      const paid = Number(b.paidAmountPaise ?? b.paidAmount) || 0;
      const due = total - paid;
      return acc + (due > 0 ? due : 0);
    }, 0);
  }, [bills]);

  return (
    <div className="page-container">
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
            Sales & Invoices
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '4px' }}>
            Browse transaction history, inspect item breakdowns, and reprint receipts
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', background: 'var(--surface-color)', padding: '4px', borderRadius: '8px', border: '1px solid var(--surface-border)' }}>
            <button
              type="button"
              onClick={() => setActiveSubTab('INVOICES')}
              className={`btn btn-sm ${activeSubTab === 'INVOICES' ? 'btn-primary' : ''}`}
              style={{ border: 'none', fontSize: '0.8rem' }}
            >
              Invoices ({bills.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('RETURNS')}
              className={`btn btn-sm ${activeSubTab === 'RETURNS' ? 'btn-primary' : ''}`}
              style={{ border: 'none', fontSize: '0.8rem' }}
            >
              Returns ({returns.length})
            </button>
          </div>
          <button 
            onClick={() => {
              const csvContent = "data:text/csv;charset=utf-8," + 
                ["Bill No,Date,Customer,Total (Rs),Paid (Rs),Payment Method,Status"]
                .concat(filteredBills.map(b => {
                  const cust = b.customerNameSnapshot || b.customerName || 'Walk-in';
                  const tot = ((b.grandTotalPaise || b.totalAmount || 0)/100).toFixed(2);
                  const paid = ((b.paidAmountPaise || b.paidAmount || 0)/100).toFixed(2);
                  const meth = b.paymentMethod || 'CASH';
                  return `"${b.billNumber}","${formatDate(b.createdAt)}","${cust}","${tot}","${paid}","${meth}","${b.paymentStatus}"`;
                })).join("\n");
              const encodedUri = encodeURI(csvContent);
              const link = document.createElement("a");
              link.setAttribute("href", encodedUri);
              link.setAttribute("download", `Shopzo_Bills_${new Date().toISOString().split('T')[0]}.csv`);
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
            }}
            className="btn btn-outline"
          >
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      {/* Overview Stat Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div className="card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(99, 102, 241, 0.12)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Receipt size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Total Invoices</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{bills.length}</div>
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.12)', color: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <IndianRupee size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Total Billed</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{formatMoney(totalRevenue)}</div>
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.12)', color: 'var(--warning)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <CreditCard size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Khata / Unpaid Credit</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: totalCreditDue > 0 ? 'var(--warning)' : 'inherit' }}>
                {formatMoney(totalCreditDue)}
              </div>
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.12)', color: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <RotateCcw size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Total Refunds ({returns.length})</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: totalRefundedPaise > 0 ? 'var(--danger)' : 'inherit' }}>
                {formatMoney(totalRefundedPaise)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {activeSubTab === 'RETURNS' ? (
        <div className="card" style={{ overflow: 'hidden' }}>
          {returns.length === 0 ? (
            <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <RotateCcw size={42} style={{ opacity: 0.3, marginBottom: '12px' }} />
              <h3 style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-primary)' }}>No returns recorded yet</h3>
              <p style={{ fontSize: '0.85rem', marginTop: '4px' }}>
                Click the Return icon on any invoice to refund items and restore stock.
              </p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--surface-border)', background: 'var(--surface-color)', color: 'var(--text-secondary)', fontSize: '0.8rem', textTransform: 'uppercase' }}>
                    <th style={{ padding: '14px 16px' }}>Date & Time</th>
                    <th style={{ padding: '14px 16px' }}>Bill #</th>
                    <th style={{ padding: '14px 16px' }}>Product</th>
                    <th style={{ padding: '14px 16px' }}>Qty Returned</th>
                    <th style={{ padding: '14px 16px' }}>Stock Restored</th>
                    <th style={{ padding: '14px 16px' }}>Reason</th>
                    <th style={{ padding: '14px 16px', textAlign: 'right' }}>Refund</th>
                  </tr>
                </thead>
                <tbody>
                  {returns.map((r) => {
                    const bill = bills.find((b) => b.id === r.billId);
                    const billItem = bill?.items?.find((i) => i.id === r.billItemId);
                    const prod = products.find((p) => p.id === r.productId);
                    const itemName = billItem?.productNameSnapshot || prod?.name || 'Product';
                    const itemUnit = billItem?.unit || prod?.unit || '';
                    return (
                      <tr key={r.id} style={{ borderBottom: '1px solid var(--surface-border)' }}>
                        <td style={{ padding: '14px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                          {formatDate(r.createdAt)}
                        </td>
                        <td style={{ padding: '14px 16px', fontWeight: 700, fontFamily: 'monospace' }}>
                          {bill?.billNumber || '—'}
                        </td>
                        <td style={{ padding: '14px 16px', fontWeight: 600 }}>{itemName}</td>
                        <td style={{ padding: '14px 16px' }}>{r.quantityReturned} {itemUnit}</td>
                        <td style={{ padding: '14px 16px' }}>
                          <span className={`badge ${r.stockRestored ? 'badge-success' : 'badge-neutral'}`} style={{ fontSize: '0.7rem' }}>
                            {r.stockRestored ? 'Yes' : 'No'}
                          </span>
                        </td>
                        <td style={{ padding: '14px 16px', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                          {r.reason || '—'}
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'right', fontWeight: 700, color: 'var(--danger)' }}>
                          -{formatMoney(r.refundAmountPaise)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <>

      {/* Filter and Search Bar */}
      <div className="card" style={{ padding: '16px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: '1', minWidth: '260px' }}>
            <div className="search-bar" style={{ width: '100%' }}>
              <Search size={18} style={{ color: 'var(--text-secondary)', marginLeft: '12px' }} />
              <input 
                type="text"
                placeholder="Search by bill #, customer name, or phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-primary)',
                  fontSize: '0.9rem',
                  outline: 'none'
                }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {/* Payment Method Filter */}
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              className="form-control"
              style={{ width: 'auto', minWidth: '130px', fontSize: '0.85rem' }}
            >
              <option value="ALL">All Payments</option>
              <option value="CASH">Cash Only</option>
              <option value="UPI">UPI Only</option>
              <option value="CARD">Card Only</option>
              <option value="KHATA">Khata / Credit</option>
              <option value="SPLIT">Split</option>
            </select>

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="form-control"
              style={{ width: 'auto', minWidth: '130px', fontSize: '0.85rem' }}
            >
              <option value="ALL">All Statuses</option>
              <option value="PAID">Fully Paid</option>
              <option value="PARTIAL">Partially Paid</option>
              <option value="UNPAID">Unpaid</option>
            </select>
          </div>
        </div>
      </div>

      {/* Invoices List / Table */}
      <div className="card" style={{ overflow: 'hidden' }}>
        {filteredBills.length === 0 ? (
          <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Receipt size={48} style={{ opacity: 0.3, marginBottom: '12px' }} />
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-primary)' }}>No invoices found</h3>
            <p style={{ fontSize: '0.85rem', marginTop: '4px' }}>
              {searchTerm || methodFilter !== 'ALL' || statusFilter !== 'ALL'
                ? 'Try adjusting your filters or search keyword'
                : 'Process your first transaction on the POS Terminal'}
            </p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--surface-border)', background: 'var(--surface-color)', color: 'var(--text-secondary)', fontSize: '0.8rem', textTransform: 'uppercase' }}>
                  <th style={{ padding: '14px 16px' }}>Invoice</th>
                  <th style={{ padding: '14px 16px' }}>Date & Time</th>
                  <th style={{ padding: '14px 16px' }}>Customer</th>
                  <th style={{ padding: '14px 16px' }}>Items</th>
                  <th style={{ padding: '14px 16px' }}>Method</th>
                  <th style={{ padding: '14px 16px' }}>Status</th>
                  <th style={{ padding: '14px 16px', textAlign: 'right' }}>Total</th>
                  <th style={{ padding: '14px 16px', textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredBills.map((bill) => {
                  const isPaid = bill.paymentStatus === 'PAID';
                  const isPartial = bill.paymentStatus === 'PARTIALLY_PAID';
                  const customerName = bill.customerNameSnapshot || bill.customerName || 'Walk-in Customer';
                  const customerPhone = bill.customerMobileSnapshot || bill.customerPhone;
                  const totalAmount = bill.grandTotalPaise || bill.totalAmount || 0;
                  const method = bill.paymentMethod || 'CASH';
                  
                  return (
                    <tr 
                      key={bill.id} 
                      style={{ borderBottom: '1px solid var(--surface-border)', transition: 'background 0.15s ease' }}
                    >
                      <td style={{ padding: '14px 16px', fontWeight: 700, fontFamily: 'monospace' }}>
                        {bill.billNumber}
                      </td>
                      <td style={{ padding: '14px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        {formatDate(bill.createdAt)}
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <div style={{ fontWeight: 600 }}>{customerName}</div>
                        {customerPhone && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{customerPhone}</div>
                        )}
                      </td>
                      <td style={{ padding: '14px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        {bill.items?.length || 0} item{(bill.items?.length || 0) === 1 ? '' : 's'}
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <span className="badge badge-info" style={{ textTransform: 'uppercase', fontSize: '0.72rem' }}>
                          {method}
                        </span>
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <span className={`badge ${isPaid ? 'badge-success' : isPartial ? 'badge-warning' : 'badge-danger'}`} style={{ fontSize: '0.72rem' }}>
                          {bill.paymentStatus}
                        </span>
                        {bill.pendingAmountPaise > 0 && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--danger)', fontWeight: 700, marginTop: '3px' }}>
                            Due: {formatMoney(bill.pendingAmountPaise)}
                          </div>
                        )}
                        {(returnsByBillId.get(bill.id) || 0) > 0 && (
                          <span className="badge badge-neutral" style={{ fontSize: '0.68rem', marginLeft: '6px' }}>
                            Returned: {formatMoney(returnsByBillId.get(bill.id) || 0)}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '14px 16px', textAlign: 'right', fontWeight: 700, fontSize: '0.95rem' }}>
                        <div>{formatMoney(totalAmount)}</div>
                        {bill.pendingAmountPaise > 0 && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--success)', fontWeight: 600 }}>
                            Paid: {formatMoney(bill.paidAmountPaise)}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                          {canCollectPayment && bill.pendingAmountPaise > 0 && (
                            <button
                              onClick={() => setPayingBill(bill)}
                              className="btn btn-primary btn-sm"
                              title="Collect Balance Payment"
                              style={{ padding: '5px 8px', fontSize: '0.74rem' }}
                            >
                              <IndianRupee size={13} /> Pay Due
                            </button>
                          )}
                          <button
                            onClick={() => setViewingBill(bill)}
                            className="btn btn-outline btn-sm btn-icon"
                            title="View / Print Receipt"
                          >
                            <Eye size={15} />
                          </button>
                          {canProcessReturn && (bill.items?.length || 0) > 0 && (
                            <button
                              onClick={() => setReturningBill(bill)}
                              className="btn btn-outline btn-sm btn-icon"
                              title="Process Return / Refund"
                              style={{ color: '#d97706' }}
                            >
                              <RotateCcw size={15} />
                            </button>
                          )}
                          {canProcessReturn && (
                            <>
                              <button
                                onClick={() => setEditingBill(bill)}
                                className="btn btn-outline btn-sm btn-icon"
                                title="Edit Invoice"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                onClick={() => setDeletingBill(bill)}
                                className="btn btn-outline btn-sm btn-icon"
                                title="Delete / Void Invoice"
                                style={{ color: 'var(--danger)' }}
                              >
                                <Trash2 size={15} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
        </>
      )}

      {/* Printable Receipt Modal */}
      {viewingBill && (
        <ReceiptModal 
          bill={bills.find((b) => b.id === viewingBill.id) || viewingBill}
          onCollectPayment={
            canCollectPayment
              ? (b) => {
                  setViewingBill(null);
                  setPayingBill(b);
                }
              : undefined
          }
          onClose={() => setViewingBill(null)} 
        />
      )}

      {/* Return / Refund Modal */}
      {returningBill && (
        <ReturnModal
          bill={returningBill}
          onClose={() => setReturningBill(null)}
        />
      )}

      {/* Collect Pending Bill Payment Modal */}
      {payingBill && (
        <PaymentModal
          bill={payingBill}
          onSave={async (amountPaise, method) => {
            await recordBillPayment(payingBill.id, amountPaise, method);
            setPayingBill(null);
          }}
          onClose={() => setPayingBill(null)}
        />
      )}

      {/* Edit Invoice Modal */}
      {editingBill && (
        <EditBillModal
          bill={bills.find((b) => b.id === editingBill.id) || editingBill}
          onClose={() => setEditingBill(null)}
        />
      )}

      {/* Delete Invoice Confirmation Modal */}
      {deletingBill && (
        <div className="modal-overlay" onClick={() => setDeletingBill(null)}>
          <div className="modal-content" style={{ maxWidth: '450px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: '1px solid var(--surface-border)' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--danger)' }}>
                Delete Invoice {deletingBill.billNumber}?
              </h3>
              <button type="button" className="btn btn-outline btn-sm btn-icon" onClick={() => setDeletingBill(null)}>
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-main)' }}>
                Are you sure you want to delete Bill <strong>{deletingBill.billNumber}</strong> ({formatMoney(deletingBill.grandTotalPaise)})? Sold quantities will be restored back to inventory and any Khata due or recorded payments for this bill will be reversed.
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setDeletingBill(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={isDeletingBill}
                  onClick={async () => {
                    setIsDeletingBill(true);
                    try {
                      await deleteBill(deletingBill.id);
                      setDeletingBill(null);
                    } finally {
                      setIsDeletingBill(false);
                    }
                  }}
                >
                  <Trash2 size={15} /> {isDeletingBill ? 'Deleting...' : 'Delete Invoice'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
