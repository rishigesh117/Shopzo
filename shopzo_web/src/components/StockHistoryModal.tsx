import React, { useMemo, useState } from 'react';
import { X, History, ArrowUpRight, ArrowDownRight, RotateCcw, Package } from 'lucide-react';
import { Product } from '../types';
import { useApp } from '../context/AppContext';
import { formatDate } from '../utils/format';

interface StockHistoryModalProps {
  product?: Product | null;
  onClose: () => void;
}

const TYPE_FILTERS = ['ALL', 'SALE', 'RESTOCK', 'RETURN', 'ADJUSTMENT'] as const;

export const StockHistoryModal: React.FC<StockHistoryModalProps> = ({ product, onClose }) => {
  const { stockMovements, products } = useApp();
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const filteredMovements = useMemo(() => {
    return stockMovements
      .filter((m) => {
        if (product && m.productId !== product.id) return false;
        if (typeFilter !== 'ALL' && (m.type || '').toUpperCase() !== typeFilter) return false;
        return true;
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [stockMovements, product, typeFilter]);

  const getBadgeStyle = (type: string) => {
    const upper = (type || '').toUpperCase();
    if (upper === 'RESTOCK') return { cls: 'badge-success', label: 'RESTOCK' };
    if (upper === 'RETURN') return { cls: 'badge-primary', label: 'RETURN' };
    if (upper === 'SALE') return { cls: 'badge-warning', label: 'SALE' };
    return { cls: 'badge-neutral', label: upper || 'ADJUSTMENT' };
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '680px', maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 24px', borderBottom: '1px solid var(--surface-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(99, 102, 241, 0.12)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <History size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>
                {product ? `Stock History: ${product.name}` : 'All Stock Movement History'}
              </h3>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0 }}>
                {product
                  ? `Current Stock: ${product.quantity} ${product.unit}`
                  : `${filteredMovements.length} recorded movement${filteredMovements.length === 1 ? '' : 's'}`}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="btn btn-outline btn-sm btn-icon">
            <X size={18} />
          </button>
        </div>

        {/* Filter Chips */}
        <div style={{ padding: '12px 24px', borderBottom: '1px solid var(--surface-border)', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {TYPE_FILTERS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`btn btn-sm ${typeFilter === t ? 'btn-primary' : 'btn-outline'}`}
              style={{ fontSize: '0.75rem', padding: '4px 10px' }}
            >
              {t === 'ALL' ? 'All Activity' : t}
            </button>
          ))}
        </div>

        {/* Movements List */}
        <div style={{ padding: '18px 24px', overflowY: 'auto', flex: 1 }}>
          {filteredMovements.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--text-muted)' }}>
              <Package size={36} style={{ opacity: 0.35, margin: '0 auto 10px' }} />
              <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>No stock movements recorded yet</div>
              <div style={{ fontSize: '0.8rem', marginTop: '4px' }}>
                Sales, restocks, and returns will appear here automatically.
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {filteredMovements.map((m) => {
                const prod = product || productMap.get(m.productId);
                const badge = getBadgeStyle(m.type);
                const isPositive = m.quantity > 0;
                const unitLabel = prod?.unit || '';

                return (
                  <div
                    key={m.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '12px 14px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--surface-raised)',
                      border: '1px solid var(--surface-border)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                      <div
                        style={{
                          width: '34px',
                          height: '34px',
                          borderRadius: '8px',
                          background: isPositive ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                          color: isPositive ? 'var(--success)' : 'var(--danger)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {m.type === 'RETURN' ? (
                          <RotateCcw size={16} />
                        ) : isPositive ? (
                          <ArrowUpRight size={17} />
                        ) : (
                          <ArrowDownRight size={17} />
                        )}
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          {!product && (
                            <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                              {prod?.name || 'Product'}
                            </span>
                          )}
                          <span className={`badge ${badge.cls}`} style={{ fontSize: '0.68rem', padding: '2px 7px' }}>
                            {badge.label}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                          {m.reason || m.notes || 'Stock update'} &bull; {formatDate(m.createdAt)}
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div
                        style={{
                          fontWeight: 800,
                          fontSize: '0.95rem',
                          color: isPositive ? 'var(--success)' : 'var(--danger)',
                        }}
                      >
                        {isPositive ? `+${m.quantity}` : m.quantity} {unitLabel}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
