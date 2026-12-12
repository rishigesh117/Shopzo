import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  UserPlus,
  Printer
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { Product, CartItem, Bill, PriceTier } from '../types';
import { formatMoney, getUnitConversionFactor } from '../utils/format';

interface BillingPageProps {
  onOpenAddCustomer: () => void;
  onBillGenerated: (bill: Bill) => void;
}

const UNIT_PAIR_MAP: Record<string, string[]> = {
  KG: ['KG', 'GRAM'],
  GRAM: ['KG', 'GRAM'],
  LITRE: ['LITRE', 'ML'],
  LITER: ['LITRE', 'ML'],
  L: ['LITRE', 'ML'],
  ML: ['LITRE', 'ML'],
  DOZEN: ['DOZEN', 'PIECE'],
};

function getSwitchableUnits(baseUnit: string): string[] {
  return UNIT_PAIR_MAP[(baseUnit || '').toUpperCase()] || [];
}

/** Returns how many base product stock units are consumed per 1 cart quantity unit. */
function getStockDeductionFactor(product: Product, selectedTier?: PriceTier, billingUnit?: string): number {
  if (selectedTier) {
    return selectedTier.quantity * getUnitConversionFactor(product.unit, selectedTier.unit);
  }
  return getUnitConversionFactor(product.unit, billingUnit || product.unit);
}

/** Computes proportional rate in paise per 1 billingUnit from the product's base rate. */
function getProportionalUnitPricePaise(product: Product, billingUnit: string): number {
  return product.sellingPricePaise * getUnitConversionFactor(product.unit, billingUnit);
}

function findMatchingTier(product: Product, quantity: number, billingUnit: string): PriceTier | undefined {
  if (!product.priceTiers || product.priceTiers.length === 0) return undefined;
  const targetUnit = billingUnit.toUpperCase();
  return product.priceTiers.find(
    (t) => (t.unit || '').toUpperCase() === targetUnit && Math.abs(Number(t.quantity) - quantity) < 0.001
  );
}

function roundQty(val: number): number {
  return Math.round(val * 1000) / 1000;
}

interface CartQuantityInputProps {
  quantity: number;
  unit: string;
  switchableUnits?: string[];
  onChangeQuantity: (newQty: number) => number;
  onChangeUnit?: (newUnit: string) => void;
}

const CartQuantityInput: React.FC<CartQuantityInputProps> = ({
  quantity,
  unit,
  switchableUnits = [],
  onChangeQuantity,
  onChangeUnit,
}) => {
  const [draft, setDraft] = useState<string>(String(quantity));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(quantity));
    }
  }, [quantity, isFocused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val === '' || /^\d*\.?\d{0,3}$/.test(val)) {
      setDraft(val);
      const parsed = parseFloat(val);
      if (!isNaN(parsed) && parsed > 0) {
        const applied = onChangeQuantity(parsed);
        if (applied !== parsed) {
          setDraft(String(applied));
        }
      }
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    const parsed = parseFloat(draft);
    if (isNaN(parsed) || parsed <= 0) {
      setDraft(String(quantity));
      return;
    }
    const applied = onChangeQuantity(parsed);
    setDraft(String(applied));
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
      <input
        type="text"
        inputMode="decimal"
        aria-label={`Quantity in ${unit || 'units'}`}
        value={draft}
        onFocus={(e) => {
          setIsFocused(true);
          e.target.select();
        }}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          }
        }}
        style={{
          width: '48px',
          textAlign: 'center',
          fontSize: '0.84rem',
          fontWeight: 700,
          padding: '3px 4px',
          border: 'none',
          borderLeft: '1px solid var(--surface-border)',
          borderRight: '1px solid var(--surface-border)',
          background: 'transparent',
          color: 'var(--text-main)',
          outline: 'none',
        }}
      />
      {switchableUnits.length > 1 && onChangeUnit ? (
        <select
          aria-label="Billing unit"
          value={unit.toUpperCase()}
          onChange={(e) => onChangeUnit(e.target.value)}
          style={{
            fontSize: '0.68rem',
            fontWeight: 700,
            color: 'var(--primary)',
            background: 'transparent',
            border: 'none',
            padding: '2px 4px',
            cursor: 'pointer',
            outline: 'none',
            textTransform: 'uppercase',
          }}
        >
          {switchableUnits.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      ) : unit ? (
        <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', paddingRight: '6px', textTransform: 'uppercase' }}>
          {unit}
        </span>
      ) : null}
    </div>
  );
};

interface CartAmountInputProps {
  subtotalPaise: number;
  onChangeAmountPaise: (newPaise: number) => void;
}

const CartAmountInput: React.FC<CartAmountInputProps> = ({ subtotalPaise, onChangeAmountPaise }) => {
  const [draft, setDraft] = useState<string>((subtotalPaise / 100).toFixed(2));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft((subtotalPaise / 100).toFixed(2));
    }
  }, [subtotalPaise, isFocused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val === '' || /^\d*\.?\d{0,2}$/.test(val)) {
      setDraft(val);
      const parsed = parseFloat(val);
      if (!isNaN(parsed) && parsed >= 0) {
        onChangeAmountPaise(Math.round(parsed * 100));
      }
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    const parsed = parseFloat(draft);
    if (isNaN(parsed) || parsed < 0) {
      setDraft((subtotalPaise / 100).toFixed(2));
      return;
    }
    const paise = Math.round(parsed * 100);
    onChangeAmountPaise(paise);
    setDraft((paise / 100).toFixed(2));
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        border: '1px solid var(--surface-border)',
        borderRadius: 'var(--radius-sm)',
        background: 'var(--surface)',
        padding: '2px 6px',
      }}
      title="Edit item amount (for loose gram or custom pricing)"
    >
      <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)', marginRight: '2px' }}>₹</span>
      <input
        type="text"
        inputMode="decimal"
        aria-label="Item total amount in rupees"
        value={draft}
        onFocus={(e) => {
          setIsFocused(true);
          e.target.select();
        }}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          }
        }}
        style={{
          width: '58px',
          textAlign: 'right',
          fontSize: '0.88rem',
          fontWeight: 800,
          border: 'none',
          background: 'transparent',
          color: 'var(--text-main)',
          outline: 'none',
        }}
      />
    </div>
  );
};

export const BillingPage: React.FC<BillingPageProps> = ({ onOpenAddCustomer, onBillGenerated }) => {
  const { products, categories, customers, createBill, showToast } = useApp();
  const { hasPermission } = useAuth();
  const canManageCustomers = hasPermission('CUSTOMERS_MANAGE');

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [cart, setCart] = useState<CartItem[]>([]);

  // Customer selection
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [walkInName, setWalkInName] = useState<string>('Walk-in Customer');
  const [walkInMobile, setWalkInMobile] = useState<string>('');

  // Payment & discount configuration
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'CREDIT' | 'SPLIT'>('CASH');
  const [customPaidAmount, setCustomPaidAmount] = useState<string>('');
  const [discountType, setDiscountType] = useState<'FLAT' | 'PERCENT'>('FLAT');
  const [discountInput, setDiscountInput] = useState<string>('');
  const [enableRoundOff, setEnableRoundOff] = useState<boolean>(false);
  const [splitCash, setSplitCash] = useState<string>('');
  const [splitUpi, setSplitUpi] = useState<string>('');
  const [splitCard, setSplitCard] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Helper for cart item unique key (product + optional tier or unit)
  const getCartItemKey = (item: CartItem): string => {
    if (item.selectedTier) return `${item.product.id}__tier_${item.selectedTier.id}`;
    return `${item.product.id}__unit_${(item.unit || item.product.unit).toUpperCase()}`;
  };

  // Filter products (supports name, brand, and barcode/SKU)
  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.brand && p.brand.toLowerCase().includes(q)) ||
        (p.barcode && p.barcode.toLowerCase().includes(q));
      const matchCategory = selectedCategory === 'ALL' || p.categoryId === selectedCategory;
      return matchSearch && matchCategory && !p.deleted;
    });
  }, [products, search, selectedCategory]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = search.trim().toLowerCase();
    if (!q) return;

    const exactBarcodeMatch = products.find(
      (p) => !p.deleted && p.barcode && p.barcode.trim().toLowerCase() === q
    );
    const targetProduct = exactBarcodeMatch || (filteredProducts.length === 1 ? filteredProducts[0] : null);
    if (targetProduct) {
      e.preventDefault();
      addToCart(targetProduct);
      setSearch('');
    }
  };

  const getMaxQtyForRow = (
    cartItems: CartItem[],
    product: Product,
    rowKey: string,
    selectedTier?: PriceTier,
    billingUnit?: string,
    alsoExcludeKey?: string
  ): number => {
    const otherUsedStock = cartItems
      .filter((i) => {
        const k = getCartItemKey(i);
        return i.product.id === product.id && k !== rowKey && k !== alsoExcludeKey;
      })
      .reduce((sum, i) => sum + i.quantity * getStockDeductionFactor(i.product, i.selectedTier, i.unit), 0);
    const remainingBaseStock = Math.max(0, Number(product.quantity) - otherUsedStock);
    const factor = getStockDeductionFactor(product, selectedTier, billingUnit);
    return factor > 0 ? roundQty(remainingBaseStock / factor) : remainingBaseStock;
  };

  // Cart operations
  const addToCart = (product: Product, tier?: PriceTier) => {
    const itemUnit = tier ? tier.unit : product.unit;
    const targetKey = tier ? `${product.id}__tier_${tier.id}` : `${product.id}__unit_${itemUnit.toUpperCase()}`;
    const pricePaise = tier ? tier.pricePaise : product.sellingPricePaise;

    const maxQty = getMaxQtyForRow(cart, product, targetKey, tier, itemUnit);
    const existing = cart.find((item) => getCartItemKey(item) === targetKey);
    const nextQty = existing ? roundQty(existing.quantity + 1) : 1;

    if (Number(product.quantity) <= 0 || maxQty <= 0) {
      showToast('This product is out of stock!', 'warning');
      return;
    }
    if (nextQty > maxQty) {
      showToast(`Only ${product.quantity} ${product.unit} available in stock.`, 'warning');
      return;
    }

    setCart((prev) => {
      const match = prev.find((item) => getCartItemKey(item) === targetKey);
      if (match) {
        return prev.map((item) =>
          getCartItemKey(item) === targetKey
            ? {
                ...item,
                quantity: nextQty,
                subtotalPaise: Math.round(nextQty * item.unitPricePaise),
              }
            : item
        );
      }
      return [
        ...prev,
        {
          product,
          quantity: 1,
          unit: itemUnit,
          unitPricePaise: pricePaise,
          subtotalPaise: pricePaise,
          isCustomPrice: false,
          selectedTier: tier,
        },
      ];
    });
  };

  const setItemQuantity = (key: string, requestedQty: number): number => {
    const target = cart.find((item) => getCartItemKey(item) === key);
    if (!target) return requestedQty;

    const activeUnit = target.selectedTier ? target.selectedTier.unit : (target.unit || target.product.unit);
    const maxQty = getMaxQtyForRow(cart, target.product, key, target.selectedTier, activeUnit);
    let finalQty = roundQty(requestedQty);
    if (finalQty > maxQty) {
      finalQty = maxQty;
      showToast(`Only ${target.product.quantity} ${target.product.unit} available in stock.`, 'warning');
    }

    setCart((prev) =>
      prev
        .map((item) => {
          if (getCartItemKey(item) === key) {
            if (finalQty <= 0) return null;
            if (!item.selectedTier && !item.isCustomPrice) {
              const matchedTier = findMatchingTier(item.product, finalQty, activeUnit);
              if (matchedTier) {
                return {
                  ...item,
                  quantity: finalQty,
                  unitPricePaise: matchedTier.pricePaise / matchedTier.quantity,
                  subtotalPaise: matchedTier.pricePaise,
                };
              }
              const propPrice = getProportionalUnitPricePaise(item.product, activeUnit);
              return {
                ...item,
                quantity: finalQty,
                unitPricePaise: propPrice,
                subtotalPaise: Math.round(finalQty * propPrice),
              };
            }
            return {
              ...item,
              quantity: finalQty,
              subtotalPaise: Math.round(finalQty * item.unitPricePaise),
            };
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
    return finalQty;
  };

  const changeCartItemUnit = (key: string, newUnit: string) => {
    const target = cart.find((item) => getCartItemKey(item) === key);
    if (!target || target.selectedTier) return;

    const currentUnit = (target.unit || target.product.unit).toUpperCase();
    const nextUnit = newUnit.toUpperCase();
    if (currentUnit === nextUnit) return;

    let convertedQty = target.quantity;
    if ((currentUnit === 'KG' && nextUnit === 'GRAM') || (currentUnit === 'LITRE' && nextUnit === 'ML')) {
      convertedQty = target.quantity === 1 ? 100 : roundQty(target.quantity * 1000);
    } else if ((currentUnit === 'GRAM' && nextUnit === 'KG') || (currentUnit === 'ML' && nextUnit === 'LITRE')) {
      convertedQty = Math.max(0.001, roundQty(target.quantity / 1000));
    } else {
      const convFactor = getUnitConversionFactor(nextUnit, currentUnit);
      convertedQty = Math.max(0.001, roundQty(target.quantity * convFactor));
    }

    const newKey = `${target.product.id}__unit_${nextUnit}`;
    const existingOther = cart.find((i) => getCartItemKey(i) === newKey);
    const combinedQty = existingOther ? roundQty(existingOther.quantity + convertedQty) : convertedQty;
    const maxQty = getMaxQtyForRow(cart, target.product, key, undefined, nextUnit, newKey);
    const finalQty = Math.min(combinedQty, maxQty);
    if (combinedQty > maxQty) {
      showToast(`Only ${target.product.quantity} ${target.product.unit} available in stock.`, 'warning');
    }
    if (finalQty <= 0) return;

    const matchedTier = findMatchingTier(target.product, finalQty, nextUnit);
    const unitPricePaise = matchedTier
      ? matchedTier.pricePaise / matchedTier.quantity
      : getProportionalUnitPricePaise(target.product, nextUnit);
    const subtotalPaise = matchedTier ? matchedTier.pricePaise : Math.round(finalQty * unitPricePaise);

    setCart((prev) => {
      const filtered = existingOther ? prev.filter((i) => getCartItemKey(i) !== newKey) : prev;
      return filtered.map((item) =>
        getCartItemKey(item) === key
          ? {
              ...item,
              unit: nextUnit,
              quantity: finalQty,
              unitPricePaise,
              subtotalPaise,
              isCustomPrice: false,
            }
          : item
      );
    });
  };

  const setItemSubtotalPaise = (key: string, newSubtotalPaise: number) => {
    const cleanPaise = Math.max(0, Math.round(newSubtotalPaise));
    setCart((prev) =>
      prev.map((item) => {
        if (getCartItemKey(item) === key) {
          const perUnit = item.quantity > 0 ? cleanPaise / item.quantity : item.unitPricePaise;
          return {
            ...item,
            unitPricePaise: perUnit,
            subtotalPaise: cleanPaise,
            isCustomPrice: true,
          };
        }
        return item;
      })
    );
  };

  const updateQuantity = (key: string, delta: number) => {
    const target = cart.find((item) => getCartItemKey(item) === key);
    if (!target) return;
    const nextQty = roundQty(target.quantity + delta);
    if (nextQty <= 0) {
      removeFromCart(key);
      return;
    }
    setItemQuantity(key, nextQty);
  };

  const removeFromCart = (key: string) => {
    setCart((prev) => prev.filter((i) => getCartItemKey(i) !== key));
  };

  const clearCart = () => {
    setCart([]);
    setCustomPaidAmount('');
    setDiscountInput('');
    setEnableRoundOff(false);
    setSplitCash('');
    setSplitUpi('');
    setSplitCard('');
  };

  // Calculations
  const subtotalPaise = useMemo(() => {
    return cart.reduce((acc, item) => acc + item.subtotalPaise, 0);
  }, [cart]);

  const discountPaise = useMemo(() => {
    const val = parseFloat(discountInput);
    if (isNaN(val) || val <= 0 || subtotalPaise <= 0) return 0;
    if (discountType === 'PERCENT') {
      const pct = Math.min(100, val);
      return Math.min(subtotalPaise, Math.round(subtotalPaise * (pct / 100)));
    }
    return Math.min(subtotalPaise, Math.round(val * 100));
  }, [discountInput, discountType, subtotalPaise]);

  const afterDiscountPaise = Math.max(0, subtotalPaise - discountPaise);

  const roundOffPaise = useMemo(() => {
    if (!enableRoundOff || afterDiscountPaise <= 0) return 0;
    return Math.round(afterDiscountPaise / 100) * 100 - afterDiscountPaise;
  }, [enableRoundOff, afterDiscountPaise]);

  const grandTotalPaise = Math.max(0, afterDiscountPaise + roundOffPaise);

  const splitPayments = useMemo(() => {
    const parseLeg = (str: string) => {
      const n = parseFloat(str);
      return !isNaN(n) && n > 0 ? Math.round(n * 100) : 0;
    };
    return [
      { method: 'CASH' as const, amountPaise: parseLeg(splitCash) },
      { method: 'UPI' as const, amountPaise: parseLeg(splitUpi) },
      { method: 'CARD' as const, amountPaise: parseLeg(splitCard) },
    ];
  }, [splitCash, splitUpi, splitCard]);

  const receivedAmountPaise = useMemo(() => {
    if (paymentMethod === 'CREDIT') return 0;
    if (paymentMethod === 'SPLIT') {
      return splitPayments.reduce((sum, s) => sum + s.amountPaise, 0);
    }
    if (customPaidAmount !== '') {
      const val = parseFloat(customPaidAmount);
      if (!isNaN(val)) return Math.max(0, Math.round(val * 100));
    }
    return grandTotalPaise;
  }, [customPaidAmount, grandTotalPaise, paymentMethod, splitPayments]);

  const paidAmountPaise = useMemo(() => {
    if (paymentMethod === 'CREDIT') return 0;
    return Math.min(receivedAmountPaise, grandTotalPaise);
  }, [receivedAmountPaise, grandTotalPaise, paymentMethod]);

  const changeReturnPaise = useMemo(() => {
    if (paymentMethod === 'CREDIT') return 0;
    return Math.max(0, receivedAmountPaise - grandTotalPaise);
  }, [receivedAmountPaise, grandTotalPaise, paymentMethod]);

  const pendingDuePaise = useMemo(() => {
    return Math.max(0, grandTotalPaise - paidAmountPaise);
  }, [grandTotalPaise, paidAmountPaise]);

  const handleCheckout = async () => {
    if (cart.length === 0) {
      alert('Cart is empty. Please add items to checkout.');
      return;
    }

    let custName = walkInName;
    let custMobile = walkInMobile;
    let custId: string | undefined = undefined;

    if (selectedCustomerId) {
      const matched = customers.find((c) => c.id === selectedCustomerId);
      if (matched) {
        custName = matched.name;
        custMobile = matched.mobileNumber;
        custId = matched.id;
      }
    } else if (paymentMethod === 'CREDIT' && !selectedCustomerId) {
      alert('Credit/Khata billing requires selecting or creating a registered customer.');
      return;
    } else if (paymentMethod === 'SPLIT') {
      if (receivedAmountPaise <= 0) {
        alert('Please enter at least one payment amount for Split Payment.');
        return;
      }
      if (pendingDuePaise > 0 && !selectedCustomerId) {
        alert('Remaining unpaid balance in Split Payment requires selecting a registered customer for Khata, or enter full payment.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const itemsPayload = cart.map((i) => {
        const billingUnit = i.selectedTier ? i.selectedTier.unit : (i.unit || i.product.unit);
        const stockDeductionQty = roundQty(i.quantity * getStockDeductionFactor(i.product, i.selectedTier, billingUnit));

        return {
          product: i.product,
          quantity: i.quantity,
          unitPricePaise: i.unitPricePaise,
          subtotalPaise: i.subtotalPaise,
          tierName: i.selectedTier ? `${i.selectedTier.name} (${i.selectedTier.quantity} ${i.selectedTier.unit})` : undefined,
          unit: billingUnit,
          stockDeductionQty,
        };
      });

      const bill = await createBill(
        { id: custId, name: custName, mobileNumber: custMobile },
        itemsPayload,
        {
          method: paymentMethod,
          paidAmountPaise,
          receivedAmountPaise,
          changeReturnedPaise: changeReturnPaise,
          discountPaise,
          roundOffPaise,
          splitPayments: paymentMethod === 'SPLIT' ? splitPayments.filter((s) => s.amountPaise > 0) : undefined,
        }
      );
      clearCart();
      onBillGenerated(bill);
    } catch (_) {
      // handled in context
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="page-container" style={{ maxWidth: '1600px' }}>
      <div className="pos-container">
        {/* Left Column: Product Catalog & Search */}
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
          {/* Top Search & Category Filter */}
          <div style={{ marginBottom: '16px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
              <Search
                size={18}
                style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-subtle)' }}
              />
              <input
                type="text"
                className="form-input"
                style={{ paddingLeft: '38px', height: '42px' }}
                placeholder="Search by name, brand, or scan barcode (Enter)..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
              />
            </div>

            <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '4px' }}>
              <button
                onClick={() => setSelectedCategory('ALL')}
                className={`btn btn-sm ${selectedCategory === 'ALL' ? 'btn-primary' : 'btn-outline'}`}
              >
                All
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedCategory(c.id)}
                  className={`btn btn-sm ${selectedCategory === c.id ? 'btn-primary' : 'btn-outline'}`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          {/* Product Grid */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
              gap: '14px',
              paddingRight: '6px',
            }}
          >
            {filteredProducts.map((p) => {
              const inCartCount = cart
                .filter((i) => i.product.id === p.id)
                .reduce((sum, i) => sum + i.quantity, 0);
              const isOut = p.quantity <= 0;
              return (
                <div
                  key={p.id}
                  onClick={() => !isOut && addToCart(p)}
                  className="card"
                  style={{
                    padding: '14px',
                    cursor: isOut ? 'not-allowed' : 'pointer',
                    opacity: isOut ? 0.6 : 1,
                    border: inCartCount > 0 ? '2px solid var(--primary)' : '1px solid var(--surface-border)',
                    position: 'relative',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    minHeight: '145px',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '6px' }}>
                      <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-main)', lineHeight: 1.3 }}>
                        {p.name}
                      </div>
                      {p.priceTiers && p.priceTiers.length > 0 && (
                        <span
                          className="badge badge-primary"
                          style={{ fontSize: '0.65rem', padding: '1px 5px', whiteSpace: 'nowrap' }}
                        >
                          Tiered
                        </span>
                      )}
                    </div>
                    {(p.brand || p.barcode) && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {[p.brand, p.barcode ? `SKU: ${p.barcode}` : null].filter(Boolean).join(' • ')}
                      </div>
                    )}

                    {/* Quick Select Price Tiers (Slabs) */}
                    {p.priceTiers && p.priceTiers.length > 0 && (
                      <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        {p.priceTiers.map((tier) => (
                          <button
                            key={tier.id}
                            type="button"
                            disabled={isOut}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!isOut) addToCart(p, tier);
                            }}
                            className="btn btn-sm"
                            style={{
                              padding: '2px 7px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              border: '1px solid var(--primary)',
                              color: 'var(--primary)',
                              borderRadius: 'var(--radius-sm)',
                              background: 'rgba(99, 102, 241, 0.08)',
                              cursor: isOut ? 'not-allowed' : 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                            }}
                            title={`Add ${tier.name}: ${tier.quantity} ${tier.unit} for ${formatMoney(tier.pricePaise)}`}
                          >
                            <span>{tier.quantity} {tier.unit}</span>
                            <span style={{ opacity: 0.6 }}>•</span>
                            <span>{formatMoney(tier.pricePaise)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--primary)' }}>
                        {formatMoney(p.sellingPricePaise)}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: isOut ? 'var(--danger)' : 'var(--text-muted)' }}>
                        {isOut ? 'Out of Stock' : `Stock: ${p.quantity} ${p.unit}`}
                      </div>
                    </div>
                    {inCartCount > 0 && (
                      <span
                        style={{
                          background: 'var(--primary)',
                          color: 'white',
                          borderRadius: 'var(--radius-full)',
                          minWidth: '24px',
                          height: '24px',
                          padding: '0 6px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                        }}
                      >
                        {inCartCount}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {filteredProducts.length === 0 && (
              <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
                No products found matching "{search}".
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Cart & Checkout Panel */}
        <div
          className="card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            padding: '18px',
            height: '100%',
            overflow: 'hidden',
          }}
        >
          {/* Cart Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--surface-border)', paddingBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShoppingCart size={20} color="var(--primary)" />
              <h3 style={{ fontSize: '1.1rem', fontWeight: 800 }}>Order Cart</h3>
              <span className="badge badge-primary">{cart.length} items</span>
            </div>
            {cart.length > 0 && (
              <button onClick={clearCart} style={{ fontSize: '0.78rem', color: 'var(--danger)', fontWeight: 600 }}>
                Clear All
              </button>
            )}
          </div>

          {/* Customer Selection Row */}
          <div style={{ padding: '12px 0', borderBottom: '1px solid var(--surface-border)' }}>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <select
                className="form-select"
                style={{ padding: '8px 10px', fontSize: '0.85rem' }}
                value={selectedCustomerId}
                onChange={(e) => {
                  setSelectedCustomerId(e.target.value);
                }}
              >
                <option value="">Walk-in Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.mobileNumber}) {c.outstandingDuePaise > 0 ? `• Due: ${formatMoney(c.outstandingDuePaise)}` : ''}
                  </option>
                ))}
              </select>
              {canManageCustomers && (
                <button
                  type="button"
                  onClick={onOpenAddCustomer}
                  className="btn btn-outline btn-sm"
                  title="Add New Customer"
                  style={{ padding: '8px 10px' }}
                >
                  <UserPlus size={16} />
                </button>
              )}
            </div>

            {!selectedCustomerId && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '8px' }}>
                <input
                  type="text"
                  className="form-input"
                  style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                  placeholder="Customer Name"
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                />
                <input
                  type="tel"
                  maxLength={10}
                  className="form-input"
                  style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                  placeholder="Mobile (Optional)"
                  value={walkInMobile}
                  onChange={(e) => setWalkInMobile(e.target.value)}
                />
              </div>
            )}
          </div>

          {/* Cart Items List */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '10px 0' }}>
            {cart.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 10px', color: 'var(--text-muted)' }}>
                <ShoppingCart size={36} color="var(--surface-border)" style={{ margin: '0 auto 10px' }} />
                <p style={{ fontSize: '0.9rem' }}>Cart is empty.</p>
                <span style={{ fontSize: '0.78rem' }}>Click products from catalog to start billing.</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {cart.map((item) => {
                  const itemKey = getCartItemKey(item);
                  const activeUnit = item.selectedTier ? item.selectedTier.unit : (item.unit || item.product.unit);
                  const switchableUnits = item.selectedTier ? [] : getSwitchableUnits(item.product.unit);
                  return (
                    <div
                      key={itemKey}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        padding: '8px 10px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--surface-raised)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <div style={{ fontWeight: 600, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', minWidth: 0, flex: 1 }}>
                          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {item.product.name}
                          </span>
                          {item.selectedTier && (
                            <span
                              className="badge badge-primary"
                              style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', whiteSpace: 'nowrap' }}
                            >
                              {item.selectedTier.name} ({item.selectedTier.quantity} {item.selectedTier.unit})
                            </span>
                          )}
                          {item.isCustomPrice && (
                            <span
                              className="badge badge-warning"
                              style={{ fontSize: '0.64rem', padding: '1px 5px', borderRadius: '4px', whiteSpace: 'nowrap' }}
                            >
                              Custom Rate
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(itemKey)}
                          style={{ color: 'var(--danger)', padding: '2px', flexShrink: 0 }}
                          title="Remove item"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                          {formatMoney(item.unitPricePaise)} {item.selectedTier ? `per ${item.selectedTier.quantity} ${item.selectedTier.unit}` : `/ ${activeUnit}`}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', border: '1px solid var(--surface-border)', borderRadius: 'var(--radius-sm)', background: 'var(--surface)' }}>
                            <button
                              type="button"
                              onClick={() => updateQuantity(itemKey, -1)}
                              style={{ padding: '4px 6px', color: 'var(--text-main)' }}
                              title="Decrease quantity"
                            >
                              <Minus size={13} />
                            </button>
                            <CartQuantityInput
                              quantity={item.quantity}
                              unit={item.selectedTier ? '' : activeUnit}
                              switchableUnits={switchableUnits}
                              onChangeQuantity={(newQty) => setItemQuantity(itemKey, newQty)}
                              onChangeUnit={(newUnit) => changeCartItemUnit(itemKey, newUnit)}
                            />
                            <button
                              type="button"
                              onClick={() => updateQuantity(itemKey, 1)}
                              style={{ padding: '4px 6px', color: 'var(--text-main)' }}
                              title="Increase quantity"
                            >
                              <Plus size={13} />
                            </button>
                          </div>

                          <CartAmountInput
                            subtotalPaise={item.subtotalPaise}
                            onChangeAmountPaise={(newPaise) => setItemSubtotalPaise(itemKey, newPaise)}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Payment & Totals Footer */}
          <div style={{ borderTop: '1px solid var(--surface-border)', paddingTop: '10px' }}>
            {/* Discount & Round-Off Controls */}
            {cart.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', border: '1px solid var(--surface-border)', borderRadius: 'var(--radius-sm)', background: 'var(--surface)', overflow: 'hidden' }}>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', padding: '0 6px' }}>Disc</span>
                  <button
                    type="button"
                    onClick={() => setDiscountType((prev) => (prev === 'FLAT' ? 'PERCENT' : 'FLAT'))}
                    style={{
                      padding: '4px 6px',
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      color: 'var(--primary)',
                      background: 'rgba(99, 102, 241, 0.1)',
                      borderLeft: '1px solid var(--surface-border)',
                      borderRight: '1px solid var(--surface-border)',
                    }}
                    title="Switch between flat ₹ and % discount"
                  >
                    {discountType === 'FLAT' ? '₹' : '%'}
                  </button>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="0"
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    style={{
                      width: '56px',
                      padding: '4px 6px',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text-main)',
                      outline: 'none',
                    }}
                  />
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={enableRoundOff}
                    onChange={(e) => setEnableRoundOff(e.target.checked)}
                    style={{ accentColor: 'var(--primary)' }}
                  />
                  Round Off
                </label>
              </div>
            )}

            {(discountPaise > 0 || roundOffPaise !== 0) && (
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '6px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Subtotal</span>
                  <span>{formatMoney(subtotalPaise)}</span>
                </div>
                {discountPaise > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--success)' }}>
                    <span>Discount {discountType === 'PERCENT' ? `(${discountInput}%)` : ''}</span>
                    <span>-{formatMoney(discountPaise)}</span>
                  </div>
                )}
                {roundOffPaise !== 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Round Off</span>
                    <span>{roundOffPaise > 0 ? '+' : '-'}{formatMoney(Math.abs(roundOffPaise))}</span>
                  </div>
                )}
              </div>
            )}

            {/* Grand Total */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '10px' }}>
              <span style={{ fontSize: '0.95rem', fontWeight: 700 }}>Total Amount:</span>
              <span style={{ fontSize: '1.6rem', fontWeight: 900, color: 'var(--primary)', letterSpacing: '-0.02em' }}>
                {formatMoney(grandTotalPaise)}
              </span>
            </div>

            {/* Payment Method Selector */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '5px', marginBottom: '10px' }}>
              {(['CASH', 'UPI', 'CARD', 'CREDIT', 'SPLIT'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  style={{
                    padding: '8px 2px',
                    borderRadius: 'var(--radius-sm)',
                    border: `1px solid ${paymentMethod === m ? 'var(--primary)' : 'var(--surface-border)'}`,
                    background: paymentMethod === m ? 'var(--primary-light)' : 'var(--surface)',
                    color: paymentMethod === m ? 'var(--primary)' : 'var(--text-muted)',
                    fontWeight: 700,
                    fontSize: '0.72rem',
                    textAlign: 'center',
                  }}
                >
                  {m}
                </button>
              ))}
            </div>

            {paymentMethod === 'SPLIT' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '10px' }}>
                <div>
                  <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>Cash (₹)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="form-input"
                    style={{ padding: '5px 8px', fontSize: '0.82rem', fontWeight: 700 }}
                    placeholder="0.00"
                    value={splitCash}
                    onChange={(e) => setSplitCash(e.target.value)}
                  />
                </div>
                <div>
                  <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>UPI (₹)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="form-input"
                    style={{ padding: '5px 8px', fontSize: '0.82rem', fontWeight: 700 }}
                    placeholder="0.00"
                    value={splitUpi}
                    onChange={(e) => setSplitUpi(e.target.value)}
                  />
                </div>
                <div>
                  <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>Card (₹)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="form-input"
                    style={{ padding: '5px 8px', fontSize: '0.82rem', fontWeight: 700 }}
                    placeholder="0.00"
                    value={splitCard}
                    onChange={(e) => setSplitCard(e.target.value)}
                  />
                </div>
              </div>
            )}

            {paymentMethod !== 'CREDIT' && paymentMethod !== 'SPLIT' && (
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '10px' }}>
                <input
                  type="number"
                  step="0.01"
                  className="form-input"
                  style={{ padding: '6px 10px', fontSize: '0.88rem', height: '38px', fontWeight: 700 }}
                  placeholder={`Received: ₹${(grandTotalPaise / 100).toFixed(2)}`}
                  value={customPaidAmount}
                  onChange={(e) => setCustomPaidAmount(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setCustomPaidAmount('')}
                  className="btn btn-outline btn-sm"
                  style={{ height: '38px', fontSize: '0.78rem' }}
                >
                  Full
                </button>
              </div>
            )}

            {/* Change to Return / Give Back (Matching Mobile App) */}
            {changeReturnPaise > 0 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 14px',
                  background: 'rgba(13, 148, 136, 0.12)',
                  border: '1.5px solid #0d9488',
                  borderRadius: 'var(--radius-md)',
                  marginBottom: '10px',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#0f766e', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Change to Give Customer
                  </div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#0f766e' }}>
                    {formatMoney(changeReturnPaise)}
                  </div>
                </div>
                <div style={{ textAlign: 'right', fontSize: '0.78rem', color: '#134e4a' }}>
                  <div>Received: <strong>{formatMoney(receivedAmountPaise)}</strong></div>
                  <div>Bill: <strong>{formatMoney(grandTotalPaise)}</strong></div>
                </div>
              </div>
            )}

            {pendingDuePaise > 0 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '6px 10px',
                  background: 'var(--danger-light)',
                  color: 'var(--danger-dark)',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  marginBottom: '10px',
                }}
              >
                <span>Balance Added to Khata:</span>
                <span>{formatMoney(pendingDuePaise)}</span>
              </div>
            )}

            <button
              onClick={handleCheckout}
              disabled={cart.length === 0 || isSubmitting}
              className="btn btn-primary btn-lg"
              style={{ width: '100%', gap: '8px', fontWeight: 800 }}
            >
              <Printer size={18} />
              {isSubmitting ? 'Generating...' : `Complete Sale (${formatMoney(paidAmountPaise)})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
