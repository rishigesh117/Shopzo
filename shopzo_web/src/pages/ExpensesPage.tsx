import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatMoney, formatDate, parseMoneyToPaise, normalizePaymentMethod } from '../utils/format';
import {
  Wallet, Plus, Trash2, X, Check, ArrowDownLeft, ArrowUpRight, BookOpen, Receipt, Search
} from 'lucide-react';

const EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Salary',
  'Transport',
  'Packaging',
  'Maintenance',
  'Other',
];

type DayBookRange = 'TODAY' | 'WEEK' | 'MONTH' | 'ALL';

interface DayBookEntry {
  id: string;
  timestamp: number;
  type: 'INFLOW' | 'OUTFLOW';
  category: string;
  description: string;
  method: string;
  amountPaise: number;
}

export const ExpensesPage: React.FC = () => {
  const {
    expenses,
    payments,
    bills,
    suppliers,
    supplierPayments,
    returns,
    createExpense,
    deleteExpense,
  } = useApp();

  const [subTab, setSubTab] = useState<'EXPENSES' | 'DAYBOOK'>('EXPENSES');
  const [rangeFilter, setRangeFilter] = useState<DayBookRange>('TODAY');
  const [searchQuery, setSearchQuery] = useState('');

  // Add Expense Modal
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expCategory, setExpCategory] = useState('Rent');
  const [expTitle, setExpTitle] = useState('');
  const [expAmountStr, setExpAmountStr] = useState('');
  const [expMethod, setExpMethod] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [expNotes, setExpNotes] = useState('');
  const [expError, setExpError] = useState('');
  const [isSavingExp, setIsSavingExp] = useState(false);

  const rangeStart = useMemo(() => {
    const now = new Date();
    if (rangeFilter === 'TODAY') {
      return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    }
    if (rangeFilter === 'WEEK') {
      return Date.now() - 7 * 86400000;
    }
    if (rangeFilter === 'MONTH') {
      return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    }
    return 0;
  }, [rangeFilter]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses
      .filter((e) => {
        if (e.createdAt < rangeStart) return false;
        if (!q) return true;
        return (
          e.title.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          (e.notes || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [expenses, rangeStart, searchQuery]);

  const totalPeriodExpensesPaise = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amountPaise, 0),
    [filteredExpenses]
  );

  const expenseCategoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    filteredExpenses.forEach((e) => {
      map.set(e.category, (map.get(e.category) || 0) + e.amountPaise);
    });
    return Array.from(map.entries())
      .map(([category, total]) => ({ category, total }))
      .sort((a, b) => b.total - a.total);
  }, [filteredExpenses]);

  // Cash & Day Book combined ledger
  const dayBookEntries = useMemo(() => {
    const billLookup = new Map(bills.map((b) => [b.id, b]));
    const supplierLookup = new Map(suppliers.map((s) => [s.id, s]));
    const entries: DayBookEntry[] = [];

    payments.forEach((p) => {
      if (p.createdAt < rangeStart) return;
      const method = normalizePaymentMethod(p.paymentMethod);
      const bill = p.billId ? billLookup.get(p.billId) : undefined;
      entries.push({
        id: `pay-${p.id}`,
        timestamp: p.createdAt,
        type: 'INFLOW',
        category: bill ? 'Sale / Due Collection' : 'Customer Payment',
        description: bill
          ? `Bill ${bill.billNumber}${bill.customerName ? ` • ${bill.customerName}` : ''}`
          : 'Khata / Bill Payment',
        method,
        amountPaise: p.amountPaise,
      });
    });

    expenses.forEach((e) => {
      if (e.createdAt < rangeStart) return;
      entries.push({
        id: `exp-${e.id}`,
        timestamp: e.createdAt,
        type: 'OUTFLOW',
        category: `Expense • ${e.category}`,
        description: e.title + (e.notes ? ` (${e.notes})` : ''),
        method: normalizePaymentMethod(e.paymentMethod),
        amountPaise: e.amountPaise,
      });
    });

    supplierPayments.forEach((sp) => {
      if (sp.createdAt < rangeStart) return;
      const supplierName = supplierLookup.get(sp.supplierId)?.name || 'Supplier';
      entries.push({
        id: `sp-${sp.id}`,
        timestamp: sp.createdAt,
        type: 'OUTFLOW',
        category: 'Supplier Payout',
        description: supplierName + (sp.notes ? ` • ${sp.notes}` : ''),
        method: normalizePaymentMethod(sp.paymentMethod),
        amountPaise: sp.amountPaise,
      });
    });

    returns.forEach((r) => {
      if (r.createdAt < rangeStart) return;
      if (r.refundAmountPaise <= 0) return;
      const bill = billLookup.get(r.billId);
      entries.push({
        id: `ret-${r.id}`,
        timestamp: r.createdAt,
        type: 'OUTFLOW',
        category: 'Sales Return Refund',
        description: `Bill ${bill?.billNumber || r.billId}${r.reason ? ` • ${r.reason}` : ''}`,
        method: 'CASH',
        amountPaise: r.refundAmountPaise,
      });
    });

    const q = searchQuery.trim().toLowerCase();
    return entries
      .filter((item) => {
        if (!q) return true;
        return (
          item.category.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.method.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [payments, bills, suppliers, expenses, supplierPayments, returns, rangeStart, searchQuery]);

  const dayBookTotals = useMemo(() => {
    let totalInflow = 0;
    let totalOutflow = 0;
    let cashNet = 0;
    let upiNet = 0;
    let cardNet = 0;

    dayBookEntries.forEach((e) => {
      const signed = e.type === 'INFLOW' ? e.amountPaise : -e.amountPaise;
      if (e.type === 'INFLOW') totalInflow += e.amountPaise;
      else totalOutflow += e.amountPaise;

      if (e.method === 'CASH') cashNet += signed;
      else if (e.method === 'UPI') upiNet += signed;
      else if (e.method === 'CARD') cardNet += signed;
    });

    return {
      totalInflow,
      totalOutflow,
      netBalance: totalInflow - totalOutflow,
      cashNet,
      upiNet,
      cardNet,
    };
  }, [dayBookEntries]);

  const openExpenseModal = () => {
    setExpCategory('Rent');
    setExpTitle('');
    setExpAmountStr('');
    setExpMethod('CASH');
    setExpNotes('');
    setExpError('');
    setShowExpenseModal(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpError('');
    if (!expTitle.trim()) {
      setExpError('Enter an expense description / title.');
      return;
    }
    const amountPaise = parseMoneyToPaise(expAmountStr);
    if (amountPaise <= 0) {
      setExpError('Amount must be greater than ₹0.');
      return;
    }

    setIsSavingExp(true);
    try {
      await createExpense({
        category: expCategory,
        title: expTitle.trim(),
        amountPaise,
        paymentMethod: expMethod,
        notes: expNotes.trim() || undefined,
      });
      setShowExpenseModal(false);
    } catch (err: any) {
      setExpError(err?.message || 'Failed to add expense');
    } finally {
      setIsSavingExp(false);
    }
  };

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--text-main)' }}>
            Expenses & Cash Day Book
          </h1>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            Track daily shop expenses and reconcile cash, UPI, and card inflows vs outflows.
          </p>
        </div>

        <button className="btn btn-primary" onClick={openExpenseModal}>
          <Plus size={16} /> Add Expense
        </button>
      </div>

      {/* Sub-tabs + Date Filter + Search */}
      <div className="card" style={{ padding: '14px 18px', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            className={`btn btn-sm ${subTab === 'EXPENSES' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setSubTab('EXPENSES')}
          >
            <Receipt size={15} /> Shop Expenses
          </button>
          <button
            className={`btn btn-sm ${subTab === 'DAYBOOK' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setSubTab('DAYBOOK')}
          >
            <BookOpen size={15} /> Cash & Day Book
          </button>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', minWidth: 0 }}>
          {(['TODAY', 'WEEK', 'MONTH', 'ALL'] as DayBookRange[]).map((r) => (
            <button
              key={r}
              className={`btn btn-sm ${rangeFilter === r ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setRangeFilter(r)}
            >
              {r === 'TODAY' ? 'Today' : r === 'WEEK' ? '7 Days' : r === 'MONTH' ? 'This Month' : 'All Time'}
            </button>
          ))}

          <div style={{ position: 'relative', flex: '1 1 180px', minWidth: '160px', maxWidth: '240px' }}>
            <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              className="form-input"
              placeholder="Filter..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: '32px' }}
            />
          </div>
        </div>
      </div>

      {subTab === 'EXPENSES' ? (
        <>
          {/* Expense Summary Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
            <div className="card" style={{ padding: '18px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.12)', color: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Wallet size={20} />
                </div>
                <div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Total Expenses</div>
                  <div style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--danger)' }}>
                    {formatMoney(totalPeriodExpensesPaise)}
                  </div>
                </div>
              </div>
              <div style={{ marginTop: '10px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {filteredExpenses.length} expense entries in selected range
              </div>
            </div>

            {expenseCategoryBreakdown.slice(0, 3).map((cat) => (
              <div key={cat.category} className="card" style={{ padding: '18px 20px' }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>{cat.category}</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-main)', marginTop: '6px' }}>
                  {formatMoney(cat.total)}
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '6px' }}>
                  {totalPeriodExpensesPaise > 0
                    ? `${Math.round((cat.total / totalPeriodExpensesPaise) * 100)}% of period expenses`
                    : '0%'}
                </div>
              </div>
            ))}
          </div>

          {/* Expenses Table */}
          {filteredExpenses.length === 0 ? (
            <div className="card" style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Receipt size={36} style={{ margin: '0 auto 10px', opacity: 0.4 }} />
              <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>No expenses in this period</div>
              <div style={{ fontSize: '0.85rem', marginTop: '4px' }}>
                Record rent, electricity, salaries, or transport costs to compute true Net Profit.
              </div>
            </div>
          ) : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Title / Description</th>
                    <th>Mode</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredExpenses.map((exp) => (
                    <tr key={exp.id}>
                      <td style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{formatDate(exp.createdAt)}</td>
                      <td>
                        <span className="badge" style={{ background: 'var(--surface-raised)', color: 'var(--text-main)' }}>
                          {exp.category}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{exp.title}</div>
                        {exp.notes && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{exp.notes}</div>}
                      </td>
                      <td>
                        <span className="badge badge-primary">{normalizePaymentMethod(exp.paymentMethod)}</span>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--danger)' }}>
                        {formatMoney(exp.amountPaise)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          className="btn btn-icon"
                          title="Delete Expense"
                          style={{ color: 'var(--danger)' }}
                          onClick={() => deleteExpense(exp.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        /* Cash & Day Book View */
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
            <div className="card" style={{ padding: '16px 18px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>Cash In (Sales & Dues)</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--success)', marginTop: '4px' }}>
                +{formatMoney(dayBookTotals.totalInflow)}
              </div>
            </div>
            <div className="card" style={{ padding: '16px 18px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>Money Out (Expenses / Suppliers / Refunds)</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--danger)', marginTop: '4px' }}>
                -{formatMoney(dayBookTotals.totalOutflow)}
              </div>
            </div>
            <div className="card" style={{ padding: '16px 18px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>Net Cash-Flow</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: dayBookTotals.netBalance >= 0 ? 'var(--primary)' : 'var(--danger)', marginTop: '4px' }}>
                {formatMoney(dayBookTotals.netBalance)}
              </div>
            </div>
            <div className="card" style={{ padding: '16px 18px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>Drawer Breakdown</div>
              <div style={{ fontSize: '0.82rem', marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span>Cash Net: <strong>{formatMoney(dayBookTotals.cashNet)}</strong></span>
                <span>UPI Net: <strong>{formatMoney(dayBookTotals.upiNet)}</strong></span>
                <span>Card Net: <strong>{formatMoney(dayBookTotals.cardNet)}</strong></span>
              </div>
            </div>
          </div>

          {dayBookEntries.length === 0 ? (
            <div className="card" style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <BookOpen size={36} style={{ margin: '0 auto 10px', opacity: 0.4 }} />
              <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>No transactions recorded in this period</div>
            </div>
          ) : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Type</th>
                    <th>Category</th>
                    <th>Details</th>
                    <th>Mode</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {dayBookEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{formatDate(entry.timestamp)}</td>
                      <td>
                        {entry.type === 'INFLOW' ? (
                          <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <ArrowDownLeft size={12} /> IN
                          </span>
                        ) : (
                          <span className="badge badge-danger" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <ArrowUpRight size={12} /> OUT
                          </span>
                        )}
                      </td>
                      <td style={{ fontWeight: 600 }}>{entry.category}</td>
                      <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{entry.description}</td>
                      <td>
                        <span className="badge badge-primary">{entry.method}</span>
                      </td>
                      <td
                        style={{
                          textAlign: 'right',
                          fontWeight: 700,
                          color: entry.type === 'INFLOW' ? 'var(--success)' : 'var(--danger)',
                        }}
                      >
                        {entry.type === 'INFLOW' ? '+' : '-'}
                        {formatMoney(entry.amountPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* Add Expense Modal */}
      {showExpenseModal && (
        <div className="modal-overlay" onClick={() => setShowExpenseModal(false)}>
          <div className="modal-content" style={{ maxWidth: '500px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: '1px solid var(--surface-border)' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Record Shop Expense</h3>
              <button type="button" className="btn btn-outline btn-sm btn-icon" onClick={() => setShowExpenseModal(false)}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveExpense} style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Category</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`btn btn-sm ${expCategory === cat ? 'btn-primary' : 'btn-outline'}`}
                      onClick={() => setExpCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Title / Description *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={`e.g., ${expCategory === 'Rent' ? 'Monthly shop rent' : 'EB bill payment'}`}
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  autoFocus
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Amount (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="form-input"
                    placeholder="0.00"
                    value={expAmountStr}
                    onChange={(e) => setExpAmountStr(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Payment Mode</label>
                  <select
                    className="form-select"
                    value={expMethod}
                    onChange={(e) => setExpMethod(e.target.value as 'CASH' | 'UPI' | 'CARD')}
                  >
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">Card / Bank</option>
                  </select>
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Notes (Optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Receipt ref or remarks..."
                  value={expNotes}
                  onChange={(e) => setExpNotes(e.target.value)}
                />
              </div>

              {expError && (
                <div style={{ padding: '10px 14px', background: 'var(--danger-light)', color: 'var(--danger-dark)', borderRadius: 'var(--radius-md)', fontSize: '0.85rem' }}>
                  {expError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowExpenseModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSavingExp}>
                  <Check size={16} /> {isSavingExp ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
