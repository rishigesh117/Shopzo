import React, { useMemo, useState } from 'react';
import { X, Plus, Trash2, Search, Check } from 'lucide-react';
import { Bill, Product } from '../types';
import { useApp } from '../context/AppContext';
import { formatMoney, getConvertibleUnits, getUnitConversionFactor, normalizePaymentMethod, parseMoneyToPaise } from '../utils/format';

interface EditBillModalProps {
  bill: Bill;
  onClose: () => void;
}

interface EditableItem {
  key: string;
  product: Product;
  quantityStr: string;
  unit: string;
  rateStr: string;
}

export const EditBillModal: React.FC<EditBillModalProps> = ({ bill, onClose }) => {
  const { products, customers, updateBill } = useApp();

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(bill.customerId || '');
  const [items, setItems] = useState<EditableItem[]>(() => {
    return (bill.items || [])
      .map((bi) => {
        const prod = products.find((p) => p.id === bi.productId);
        if (!prod) return null;
        return {
          key: bi.id,
          product: prod,
          quantityStr: String(bi.quantity),
          unit: bi.unit || prod.unit,
          rateStr: ((Number(bi.sellingPricePaise) || 0) / 100).toFixed(2),
        };
      })
      .filter(Boolean) as EditableItem[];
  });

  const [productSearch, setProductSearch] = useState('');
  const [discountStr, setDiscountStr] = useState<string>(
    bill.discountPaise ? (bill.discountPaise / 100).toFixed(2) : '0'
  );
  const [autoRoundOff, setAutoRoundOff] = useState<boolean>(Boolean(bill.roundOffPaise));

  const initialMethod = normalizePaymentMethod(bill.paymentMethod);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'CREDIT'>(
    initialMethod === 'UPI' || initialMethod === 'CARD' || initialMethod === 'KHATA'
      ? initialMethod === 'KHATA'
        ? 'CREDIT'
        : initialMethod
      : 'CASH'
  );
  const [paidAmountStr, setPaidAmountStr] = useState<string>(
    ((Number(bill.paidAmountPaise) || 0) / 100).toFixed(2)
  );
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const searchableProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [products, productSearch]);

  const subtotalPaise = useMemo(() => {
    return items.reduce((sum, it) => {
      const qty = parseFloat(it.quantityStr) || 0;
      const ratePaise = parseMoneyToPaise(it.rateStr);
      return sum + Math.round(qty * ratePaise);
    }, 0);
  }, [items]);

  const discountPaise = Math.max(0, Math.min(subtotalPaise, parseMoneyToPaise(discountStr)));
  const afterDiscount = Math.max(0, subtotalPaise - discountPaise);
  const roundedTotal = autoRoundOff ? Math.round(afterDiscount / 100) * 100 : afterDiscount;
  const roundOffPaise = roundedTotal - afterDiscount;
  const grandTotalPaise = roundedTotal;

  const handleAddProduct = (p: Product) => {
    setItems((prev) => [
      ...prev,
      {
        key: `${p.id}-${Date.now()}-${Math.random()}`,
        product: p,
        quantityStr: '1',
        unit: p.unit,
        rateStr: (p.sellingPricePaise / 100).toFixed(2),
      },
    ]);
    setProductSearch('');
  };

  const handleUnitChange = (key: string, nextUnit: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.key !== key) return it;
        const factor = getUnitConversionFactor(it.product.unit, nextUnit);
        const nextRatePaise = Math.round(it.product.sellingPricePaise * factor);
        return {
          ...it,
          unit: nextUnit,
          rateStr: (nextRatePaise / 100).toFixed(2),
        };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (items.length === 0) {
      setError('Invoice must have at least one item (or use Delete Invoice to remove it completely).');
      return;
    }
    for (const it of items) {
      const q = parseFloat(it.quantityStr);
      if (isNaN(q) || q <= 0) {
        setError(`Enter a valid quantity for ${it.product.name}.`);
        return;
      }
      if (parseMoneyToPaise(it.rateStr) < 0) {
        setError(`Enter a valid price for ${it.product.name}.`);
        return;
      }
    }

    const matchedCust = customers.find((c) => c.id === selectedCustomerId);
    const customerInfo = matchedCust
      ? { id: matchedCust.id, name: matchedCust.name, mobileNumber: matchedCust.mobileNumber }
      : { name: 'Walk-in Customer', mobileNumber: '' };

    const paidPaise =
      paymentMethod === 'CREDIT'
        ? 0
        : Math.min(grandTotalPaise, Math.max(0, parseMoneyToPaise(paidAmountStr)));

    setIsSaving(true);
    try {
      await updateBill(
        bill.id,
        customerInfo,
        items.map((it) => {
          const qty = parseFloat(it.quantityStr) || 0;
          const ratePaise = parseMoneyToPaise(it.rateStr);
          const factor = getUnitConversionFactor(it.product.unit, it.unit);
          return {
            product: it.product,
            quantity: qty,
            unitPricePaise: ratePaise,
            subtotalPaise: Math.round(qty * ratePaise),
            unit: it.unit,
            stockDeductionQty: Math.round(qty * factor * 1000) / 1000,
          };
        }),
        {
          method: paymentMethod,
          paidAmountPaise: paidPaise,
          discountPaise,
          roundOffPaise,
        }
      );
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to update invoice');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: '760px' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: '1px solid var(--surface-border)' }}>
          <div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Edit Invoice {bill.billNumber}</h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              Stock, customer Khata due, and payment totals will automatically adjust.
            </p>
          </div>
          <button type="button" className="btn btn-outline btn-sm btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Customer Selection */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Customer</label>
            <select
              className="form-select"
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
            >
              <option value="">Walk-in Customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.mobileNumber ? `(${c.mobileNumber})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Add Product to Bill */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Add Another Item (Optional)</label>
            <div style={{ position: 'relative' }}>
              <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="form-input"
                placeholder="Search product by name or barcode to add..."
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                style={{ paddingLeft: '34px' }}
              />
            </div>
            {searchableProducts.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                {searchableProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={() => handleAddProduct(p)}
                  >
                    <Plus size={13} /> {p.name} ({formatMoney(p.sellingPricePaise)}/{p.unit})
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Items Table */}
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th style={{ width: '100px' }}>Qty</th>
                  <th style={{ width: '95px' }}>Unit</th>
                  <th style={{ width: '115px' }}>Rate (₹)</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                  <th style={{ width: '44px' }}></th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => {
                  const qty = parseFloat(it.quantityStr) || 0;
                  const lineTotal = Math.round(qty * parseMoneyToPaise(it.rateStr));
                  const unitOptions = getConvertibleUnits(it.product.unit);
                  return (
                    <tr key={it.key}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{it.product.name}</div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                          In stock: {it.product.quantity} {it.product.unit}
                        </div>
                      </td>
                      <td>
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          className="form-input"
                          value={it.quantityStr}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((row) => (row.key === it.key ? { ...row, quantityStr: e.target.value } : row))
                            )
                          }
                        />
                      </td>
                      <td>
                        <select
                          className="form-select"
                          value={it.unit}
                          onChange={(e) => handleUnitChange(it.key, e.target.value)}
                        >
                          {unitOptions.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="form-input"
                          value={it.rateStr}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((row) => (row.key === it.key ? { ...row, rateStr: e.target.value } : row))
                            )
                          }
                        />
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatMoney(lineTotal)}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-icon"
                          style={{ color: 'var(--danger)' }}
                          onClick={() => setItems((prev) => prev.filter((row) => row.key !== it.key))}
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

          {/* Discount, Round-off & Payment Details */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px', padding: '16px', borderRadius: 'var(--radius-md)', background: 'var(--surface-raised)' }}>
            <div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>New Grand Total</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--primary)', marginTop: '2px' }}>
                {formatMoney(grandTotalPaise)}
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '4px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={autoRoundOff}
                  onChange={(e) => setAutoRoundOff(e.target.checked)}
                />
                Round Off {roundOffPaise !== 0 ? `(${roundOffPaise > 0 ? '+' : ''}${(roundOffPaise / 100).toFixed(2)})` : ''}
              </label>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Discount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="form-input"
                value={discountStr}
                onChange={(e) => setDiscountStr(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Payment Mode</label>
              <select
                className="form-select"
                value={paymentMethod}
                onChange={(e) => {
                  const next = e.target.value as 'CASH' | 'UPI' | 'CARD' | 'CREDIT';
                  setPaymentMethod(next);
                  if (next === 'CREDIT') setPaidAmountStr('0.00');
                  else setPaidAmountStr((grandTotalPaise / 100).toFixed(2));
                }}
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
                <option value="CREDIT">Khata / Credit</option>
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Paid Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={paymentMethod === 'CREDIT'}
                className="form-input"
                value={paymentMethod === 'CREDIT' ? '0.00' : paidAmountStr}
                onChange={(e) => setPaidAmountStr(e.target.value)}
              />
            </div>
          </div>

          {error && (
            <div style={{ padding: '10px 14px', background: 'var(--danger-light)', color: 'var(--danger-dark)', borderRadius: 'var(--radius-md)', fontSize: '0.85rem' }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button type="button" className="btn btn-outline" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isSaving}>
              <Check size={16} /> {isSaving ? 'Saving Changes...' : 'Save Bill Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
