export function formatMoney(paise: number = 0): string {
  const rupees = (paise / 100).toFixed(2);
  return `₹${rupees}`;
}

export function parseMoneyToPaise(rupees: number | string): number {
  const num = typeof rupees === 'string' ? parseFloat(rupees) : rupees;
  if (isNaN(num)) return 0;
  return Math.round(num * 100);
}

export function formatDate(timestamp: number): string {
  if (!timestamp) return '—';
  const d = new Date(timestamp);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateOnly(timestamp: number): string {
  if (!timestamp) return '—';
  const d = new Date(timestamp);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function generateBillNumber(existingBills?: { billNumber?: string }[], prefix = '#'): string {
  let maxNum = 1000;
  if (existingBills && Array.isArray(existingBills)) {
    existingBills.forEach((b) => {
      if (b.billNumber) {
        const clean = b.billNumber.replace(/^#(PO-)?/, '');
        const num = parseInt(clean, 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    });
  }
  return `${prefix}${maxNum + 1}`;
}

export function getStockStatus(quantity: number, minStockLevel: number): 'OUT_OF_STOCK' | 'LOW_STOCK' | 'IN_STOCK' {
  if (quantity <= 0) return 'OUT_OF_STOCK';
  if (quantity <= minStockLevel) return 'LOW_STOCK';
  return 'IN_STOCK';
}

/** Returns all convertible units for a given base or billed unit (e.g. KG <-> GRAM, LITRE <-> ML, DOZEN <-> PIECE). */
export function getConvertibleUnits(unit: string): string[] {
  const u = (unit || '').toUpperCase();
  if (u === 'KG' || u === 'GRAM') return ['KG', 'GRAM'];
  if (u === 'LITRE' || u === 'LITER' || u === 'L' || u === 'ML') return ['LITRE', 'ML'];
  if (u === 'DOZEN') return ['DOZEN', 'PIECE'];
  return [unit || 'PIECE'];
}

/** Converts 1 unit of billingUnit into baseUnit (e.g. GRAM on KG => 0.001, KG on GRAM => 1000). */
export function getUnitConversionFactor(baseUnit: string, billingUnit: string): number {
  const normalize = (val: string) => {
    const up = (val || '').toUpperCase();
    if (up === 'LITER' || up === 'L') return 'LITRE';
    if (up === 'PCS' || up === 'PC') return 'PIECE';
    return up;
  };
  const base = normalize(baseUnit);
  const active = normalize(billingUnit || baseUnit);
  if (base === active) return 1;
  if ((base === 'KG' && active === 'GRAM') || (base === 'LITRE' && active === 'ML')) return 0.001;
  if ((base === 'GRAM' && active === 'KG') || (base === 'ML' && active === 'LITRE')) return 1000;
  if (base === 'DOZEN' && active === 'PIECE') return 1 / 12;
  if (base === 'PIECE' && active === 'DOZEN') return 12;
  return 1;
}

/** Normalizes payment method values across web ('CREDIT') and mobile ('KHATA'). */
export function normalizePaymentMethod(method?: string): 'CASH' | 'UPI' | 'CARD' | 'KHATA' | 'SPLIT' {
  const upper = (method || 'CASH').toUpperCase();
  if (upper === 'CREDIT' || upper === 'KHATA') return 'KHATA';
  if (upper === 'UPI') return 'UPI';
  if (upper === 'CARD') return 'CARD';
  if (upper === 'SPLIT') return 'SPLIT';
  return 'CASH';
}

/** Builds a WhatsApp share URL, auto-prefixing 91 for 10-digit Indian mobile numbers. */
export function buildWhatsAppUrl(mobileNumber: string | undefined | null, message: string): string {
  const digits = (mobileNumber || '').replace(/\D/g, '');
  const phone = digits.length === 10 ? `91${digits}` : digits;
  const encoded = encodeURIComponent(message);
  return phone ? `https://wa.me/${phone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
