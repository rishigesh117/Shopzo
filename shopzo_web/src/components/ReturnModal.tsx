import React, { useMemo, useState } from 'react';
import { X, RotateCcw, CheckCircle2, AlertCircle } from 'lucide-react';
import { Bill } from '../types';
import { useApp } from '../context/AppContext';
import { formatMoney, getConvertibleUnits, getUnitConversionFactor } from '../utils/format';

interface ReturnModalProps {
  bill: Bill;
  onClose: () => void;
}

const PRESET_REASONS = ['Customer Return', 'Damaged / Defective', 'Expired', 'Wrong Item'];

export const ReturnModal: React.FC<ReturnModalProps> = ({ bill, onClose }) => {
  const { returns, processReturn } = useApp();
  const billItems = bill.items || [];

  const returnedByItemId = useMemo(() => {
    const map = new Map<string, number>();
    returns
      .filter((r) => r.billId === bill.id)
      .forEach((r) => {
        map.set(r.billItemId, (map.get(r.billItemId) || 0) + Number(r.quantityReturned || 0));
      });
    return map;
  }, [returns, bill.id]);

  const initialItem = billItems.find((i) => {
    const prev = returnedByItemId.get(i.id) || 0;
    return i.quantity - prev > 0.0001;
  }) || billItems[0];

  const [selectedItemId, setSelectedItemId] = useState<string>(initialItem?.id || '');
  const [returnUnit, setReturnUnit] = useState<string>(initialItem?.unit || 'PIECE');
  const [returnQtyStr, setReturnQtyStr] = useState<string>(() => {
    if (!initialItem) return '1';
    const avail = Math.max(0, Math.round((initialItem.quantity - (returnedByItemId.get(initialItem.id) || 0)) * 10000) / 10000);
    return String(Math.min(1, avail) || avail);
  });
  const [stockRestored, setStockRestored] = useState<boolean>(true);
  const [reason, setReason] = useState<string>('Customer Return');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selectedItem = billItems.find((i) => i.id === selectedItemId) || null;
  const availableUnits = selectedItem ? getConvertibleUnits(selectedItem.unit) : [];
  const alreadyReturned = selectedItem ? (returnedByItemId.get(selectedItem.id) || 0) : 0;
  const maxReturnable = selectedItem
    ? Math.max(0, Math.round((selectedItem.quantity - alreadyReturned) * 10000) / 10000)
    : 0;

  const toBilledFactor = selectedItem ? getUnitConversionFactor(selectedItem.unit, returnUnit) : 1;
  const fromBilledFactor = selectedItem ? getUnitConversionFactor(returnUnit, selectedItem.unit) : 1;
  const maxInSelectedUnit = Math.max(0, Math.round(maxReturnable * fromBilledFactor * 1000) / 1000);

  const parsedQty = parseFloat(returnQtyStr);
  const qtyInBilledUnit = !isNaN(parsedQty) && parsedQty > 0 ? parsedQty * toBilledFactor : 0;
  const validBilledQty = qtyInBilledUnit > 0 ? Math.min(qtyInBilledUnit, maxReturnable) : 0;
  const estimatedRefundPaise = selectedItem && selectedItem.quantity > 0
    ? Math.min(
        selectedItem.subtotalPaise,
        Math.round((selectedItem.subtotalPaise / selectedItem.quantity) * validBilledQty)
      )
    : 0;

  const handleSelectItem = (itemId: string) => {
    setSelectedItemId(itemId);
    setError(null);
    const target = billItems.find((i) => i.id === itemId);
    if (target) {
      setReturnUnit(target.unit);
      const avail = Math.max(0, Math.round((target.quantity - (returnedByItemId.get(itemId) || 0)) * 10000) / 10000);
      setReturnQtyStr(avail > 0 ? String(Math.min(1, avail) || avail) : '0');
    }
  };

  const handleSwitchUnit = (nextUnit: string) => {
    if (!selectedItem || nextUnit === returnUnit) return;
    const convFactor = getUnitConversionFactor(nextUnit, returnUnit);
    const currentVal = parseFloat(returnQtyStr);
    setReturnUnit(nextUnit);
    if (!isNaN(currentVal) && currentVal > 0) {
      const converted = Math.round(currentVal * convFactor * 1000) / 1000;
      setReturnQtyStr(String(converted));
    }
  };

  const quickPresets = useMemo(() => {
    if (!selectedItem || maxReturnable <= 0) return [];
    const upper = selectedItem.unit.toUpperCase();
    const candidates: { label: string; qty: number; unit: string }[] = [];
    if (upper === 'KG' || upper === 'GRAM') {
      candidates.push(
        { label: '100 g', qty: 100, unit: 'GRAM' },
        { label: '250 g', qty: 250, unit: 'GRAM' },
        { label: '500 g', qty: 500, unit: 'GRAM' },
        { label: '1 Kg', qty: 1, unit: 'KG' }
      );
    } else if (upper === 'LITRE' || upper === 'LITER' || upper === 'L' || upper === 'ML') {
      candidates.push(
        { label: '100 ml', qty: 100, unit: 'ML' },
        { label: '250 ml', qty: 250, unit: 'ML' },
        { label: '500 ml', qty: 500, unit: 'ML' },
        { label: '1 L', qty: 1, unit: 'LITRE' }
      );
    } else if (upper === 'DOZEN') {
      candidates.push(
        { label: '1 Pcs', qty: 1, unit: 'PIECE' },
        { label: '6 Pcs', qty: 6, unit: 'PIECE' },
        { label: '1 Dozen', qty: 1, unit: 'DOZEN' }
      );
    }
    return candidates.filter(
      (c) => c.qty * getUnitConversionFactor(selectedItem.unit, c.unit) <= maxReturnable + 0.0001
    );
  }, [selectedItem, maxReturnable]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!selectedItem) {
      setError('Select an item to return');
      return;
    }
    if (maxReturnable <= 0) {
      setError('This item has already been fully returned');
      return;
    }
    if (isNaN(parsedQty) || parsedQty <= 0) {
      setError('Please enter a valid return quantity greater than 0');
      return;
    }
    if (qtyInBilledUnit > maxReturnable + 0.0001) {
      setError(`Maximum returnable quantity is ${maxInSelectedUnit} ${returnUnit} (${maxReturnable} ${selectedItem.unit})`);
      return;
    }

    const reasonWithUnit =
      returnUnit.toUpperCase() !== selectedItem.unit.toUpperCase()
        ? `${reason.trim() || 'Customer Return'} (${parsedQty} ${returnUnit})`
        : reason;

    setIsSubmitting(true);
    try {
      await processReturn({
        billId: bill.id,
        billItemId: selectedItem.id,
        quantityToReturn: qtyInBilledUnit,
        stockRestored,
        reason: reasonWithUnit,
      });
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to process return');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '540px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: '1px solid var(--surface-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.15)', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <RotateCcw size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>
                Process Return — {bill.billNumber}
              </h3>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0 }}>
                {bill.customerNameSnapshot || 'Walk-in Customer'} &bull; Bill Total: {formatMoney(bill.grandTotalPaise)}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="btn btn-outline btn-sm btn-icon">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: '20px 24px' }}>
          {error && (
            <div style={{ padding: '10px 12px', background: 'var(--danger-light)', color: 'var(--danger-dark)', borderRadius: 'var(--radius-md)', marginBottom: '14px', fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {billItems.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--text-muted)' }}>
              No line items found on this bill.
            </div>
          ) : (
            <>
              <div className="form-group">
                <label className="form-label">Select Item to Return</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '180px', overflowY: 'auto' }}>
                  {billItems.map((item) => {
                    const prevRet = returnedByItemId.get(item.id) || 0;
                    const avail = Math.max(0, Math.round((item.quantity - prevRet) * 1000) / 1000);
                    const isSelected = item.id === selectedItemId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectItem(item.id)}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '10px 12px',
                          borderRadius: 'var(--radius-md)',
                          border: `1px solid ${isSelected ? 'var(--primary)' : 'var(--surface-border)'}`,
                          background: isSelected ? 'rgba(99, 102, 241, 0.08)' : 'var(--surface-raised)',
                          textAlign: 'left',
                          opacity: avail <= 0 ? 0.55 : 1,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-main)' }}>
                            {item.productNameSnapshot}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            Billed: {item.quantity} {item.unit} ({formatMoney(item.subtotalPaise)})
                            {prevRet > 0 ? ` • Returned: ${prevRet} ${item.unit}` : ''}
                          </div>
                        </div>
                        <span className={`badge ${avail > 0 ? 'badge-info' : 'badge-neutral'}`} style={{ fontSize: '0.7rem' }}>
                          {avail > 0 ? `${avail} ${item.unit} left` : 'Fully Returned'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedItem && (
                <>
                  <div className="form-group">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <label className="form-label" style={{ margin: 0 }}>
                        Return Quantity ({returnUnit})
                      </label>
                      {maxReturnable > 0 && (
                        <button
                          type="button"
                          onClick={() => setReturnQtyStr(String(maxInSelectedUnit))}
                          style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--primary)' }}
                        >
                          Full ({maxInSelectedUnit} {returnUnit})
                        </button>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <input
                        type="number"
                        step="any"
                        min="0.001"
                        max={maxInSelectedUnit || undefined}
                        className="form-input"
                        value={returnQtyStr}
                        onChange={(e) => setReturnQtyStr(e.target.value)}
                        disabled={maxReturnable <= 0}
                        required
                        style={{ flex: 1 }}
                      />
                      {availableUnits.length > 1 && (
                        <select
                          className="form-select"
                          value={returnUnit}
                          onChange={(e) => handleSwitchUnit(e.target.value)}
                          disabled={maxReturnable <= 0}
                          style={{ width: '115px', fontWeight: 600 }}
                        >
                          {availableUnits.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {quickPresets.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                        {quickPresets.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            className={`btn btn-sm ${
                              returnUnit === preset.unit && parseFloat(returnQtyStr) === preset.qty
                                ? 'btn-primary'
                                : 'btn-outline'
                            }`}
                            style={{ fontSize: '0.74rem', padding: '4px 10px' }}
                            onClick={() => {
                              setReturnUnit(preset.unit);
                              setReturnQtyStr(String(preset.qty));
                            }}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {returnUnit.toUpperCase() !== selectedItem.unit.toUpperCase() && validBilledQty > 0 && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '6px' }}>
                        Equivalent to <strong>{Math.round(validBilledQty * 10000) / 10000} {selectedItem.unit}</strong> returned from {selectedItem.quantity} {selectedItem.unit} billed
                      </div>
                    )}
                  </div>

                  <div className="form-group">
                    <label className="form-label">Return Reason</label>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
                      {PRESET_REASONS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setReason(preset)}
                          className={`btn btn-sm ${reason === preset ? 'btn-primary' : 'btn-outline'}`}
                          style={{ fontSize: '0.73rem', padding: '4px 9px' }}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Enter reason or note..."
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </div>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--surface-raised)',
                      border: '1px solid var(--surface-border)',
                      cursor: 'pointer',
                      marginBottom: '16px',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={stockRestored}
                      onChange={(e) => setStockRestored(e.target.checked)}
                      style={{ width: '16px', height: '16px', accentColor: 'var(--primary)' }}
                    />
                    <span>Restore returned quantity back to inventory stock</span>
                  </label>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '12px 14px',
                      borderRadius: 'var(--radius-md)',
                      background: 'rgba(16, 185, 129, 0.08)',
                      border: '1px solid rgba(16, 185, 129, 0.25)',
                      marginBottom: '18px',
                    }}
                  >
                    <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-main)' }}>
                      {bill.pendingAmountPaise > 0 ? 'Refund / Khata Credit Adjustment:' : 'Refund Amount:'}
                    </span>
                    <span style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--success)' }}>
                      {formatMoney(estimatedRefundPaise)}
                    </span>
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" onClick={onClose} className="btn btn-outline">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || maxReturnable <= 0}
                  className="btn btn-primary"
                >
                  <CheckCircle2 size={16} />
                  {isSubmitting ? 'Processing...' : 'Confirm Return'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};
