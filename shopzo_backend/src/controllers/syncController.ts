import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/authMiddleware';
import { pool, memoryDb, useMemoryDb, ensureCloudSchema } from '../db';

export interface SyncOperation {
  id: string; // Queue item id from Android
  entityType:
    | 'CATEGORY'
    | 'PRODUCT'
    | 'STOCK_MOVEMENT'
    | 'CUSTOMER'
    | 'BILL'
    | 'BILL_ITEM'
    | 'PAYMENT'
    | 'RETURN'
    | 'SUPPLIER'
    | 'PURCHASE_BILL'
    | 'SUPPLIER_PAYMENT'
    | 'EXPENSE';
  entityId: string; // Client-side UUID
  operationType: 'CREATE' | 'UPDATE' | 'DELETE';
  payload: any;
  shopId: string;
  createdAt: number;
}

export async function pushSync(req: AuthenticatedRequest, res: Response) {
  const shopId = req.shopId!;
  const { operations } = req.body;

  if (!Array.isArray(operations)) {
    return res.status(400).json({ error: 'Operations must be an array' });
  }

  const syncedIds: string[] = [];
  if (!useMemoryDb) {
    await ensureCloudSchema();
  }

  for (const op of operations) {
    if (!op.entityId || !op.entityType) {
      continue;
    }
    op.shopId = shopId;

    try {
      // Always update in-memory store so changes are immediately available across endpoints
      processMemoryOperation(op, shopId);

      if (!useMemoryDb) {
        try {
          await processDbOperation(op, shopId);
        } catch (dbErr) {
          console.warn(`DB write failed for ${op.id} (${op.entityType}), retained in memory:`, dbErr);
        }
      }
      syncedIds.push(op.id);
    } catch (err) {
      // If error occurs on single item, continue processing others safely
      console.error(`Error processing sync item ${op.id} (${op.entityType}):`, err);
    }
  }

  // Persist memory store to disk on push operations
  memoryDb.saveToDisk();

  return res.json({ syncedIds, serverTime: Date.now() });
}

function parsePayload(payload: any): any {
  if (!payload) return {};
  if (typeof payload === 'string') {
    try {
      return JSON.parse(payload);
    } catch (_) {
      return {};
    }
  }
  return payload;
}

function processMemoryOperation(op: SyncOperation, shopId: string) {
  const p = parsePayload(op.payload);
  const entityId = op.entityId;

  switch (op.entityType) {
    case 'CATEGORY':
      memoryDb.categories.set(entityId, { ...p, id: entityId, shopId, updatedAt: p.updatedAt || Date.now() });
      break;
    case 'PRODUCT':
      memoryDb.products.set(entityId, { ...p, id: entityId, shopId, updatedAt: p.updatedAt || Date.now() });
      break;
    case 'STOCK_MOVEMENT':
      if (!memoryDb.stockMovements.has(entityId)) {
        memoryDb.stockMovements.set(entityId, { ...p, id: entityId, shopId });
      }
      break;
    case 'CUSTOMER':
      memoryDb.customers.set(entityId, { ...p, id: entityId, shopId, updatedAt: p.updatedAt || Date.now() });
      break;
    case 'BILL':
      if (op.operationType === 'DELETE') {
        memoryDb.bills.delete(entityId);
        for (const [itemId, item] of memoryDb.billItems.entries()) {
          if (item.billId === entityId) memoryDb.billItems.delete(itemId);
        }
        for (const [payId, pay] of memoryDb.payments.entries()) {
          if (pay.billId === entityId) memoryDb.payments.delete(payId);
        }
        for (const [retId, ret] of memoryDb.returns.entries()) {
          if (ret.billId === entityId) memoryDb.returns.delete(retId);
        }
      } else {
        memoryDb.bills.set(entityId, { ...p, id: entityId, shopId, updatedAt: p.updatedAt || Date.now() });
      }
      break;
    case 'BILL_ITEM':
      if (op.operationType === 'DELETE') {
        memoryDb.billItems.delete(entityId);
      } else {
        memoryDb.billItems.set(entityId, { ...p, id: entityId, shopId });
      }
      break;
    case 'PAYMENT':
      if (op.operationType === 'DELETE') {
        memoryDb.payments.delete(entityId);
      } else if (!memoryDb.payments.has(entityId)) {
        memoryDb.payments.set(entityId, { ...p, id: entityId, shopId });
      }
      break;
    case 'RETURN':
      if (op.operationType === 'DELETE') {
        memoryDb.returns.delete(entityId);
      } else if (!memoryDb.returns.has(entityId)) {
        memoryDb.returns.set(entityId, { ...p, id: entityId, shopId });
      }
      break;
    case 'SUPPLIER':
      memoryDb.suppliers.set(entityId, {
        ...p,
        id: entityId,
        shopId,
        deleted: op.operationType === 'DELETE' ? true : (p.deleted || false),
        updatedAt: p.updatedAt || Date.now(),
      });
      break;
    case 'PURCHASE_BILL':
      if (op.operationType === 'DELETE') {
        memoryDb.purchaseBills.delete(entityId);
        for (const [spId, sp] of memoryDb.supplierPayments.entries()) {
          if (sp.purchaseBillId === entityId) memoryDb.supplierPayments.delete(spId);
        }
      } else {
        memoryDb.purchaseBills.set(entityId, { ...p, id: entityId, shopId, updatedAt: p.updatedAt || Date.now() });
      }
      break;
    case 'SUPPLIER_PAYMENT':
      if (op.operationType === 'DELETE') {
        memoryDb.supplierPayments.delete(entityId);
      } else if (!memoryDb.supplierPayments.has(entityId)) {
        memoryDb.supplierPayments.set(entityId, { ...p, id: entityId, shopId });
      }
      break;
    case 'EXPENSE':
      memoryDb.expenses.set(entityId, {
        ...p,
        id: entityId,
        shopId,
        deleted: op.operationType === 'DELETE' ? true : (p.deleted || false),
        updatedAt: p.updatedAt || Date.now(),
      });
      break;
  }
}

async function processDbOperation(op: SyncOperation, shopId: string) {
  const p = parsePayload(op.payload);
  const entityId = op.entityId;
  const now = Date.now();

  switch (op.entityType) {
    case 'CATEGORY':
      await pool.query(
        `INSERT INTO categories (id, shop_id, name, created_at, updated_at, deleted)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, updated_at = EXCLUDED.updated_at, deleted = EXCLUDED.deleted`,
        [entityId, shopId, p.name || 'Category', p.createdAt || now, p.updatedAt || now, p.deleted || false]
      );
      break;

    case 'PRODUCT':
      await pool.query(
        `INSERT INTO products (id, shop_id, category_id, name, brand, barcode, buying_price_paise, selling_price_paise, quantity, unit, min_stock_level, price_tiers, created_at, updated_at, deleted)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (id) DO UPDATE SET
           category_id = EXCLUDED.category_id,
           name = EXCLUDED.name,
           brand = EXCLUDED.brand,
           barcode = EXCLUDED.barcode,
           buying_price_paise = EXCLUDED.buying_price_paise,
           selling_price_paise = EXCLUDED.selling_price_paise,
           quantity = EXCLUDED.quantity,
           unit = EXCLUDED.unit,
           min_stock_level = EXCLUDED.min_stock_level,
           price_tiers = EXCLUDED.price_tiers,
           updated_at = EXCLUDED.updated_at,
           deleted = EXCLUDED.deleted`,
        [
          entityId,
          shopId,
          p.categoryId || '',
          p.name || 'Product',
          p.brand || null,
          p.barcode || null,
          p.buyingPricePaise || 0,
          p.sellingPricePaise || 0,
          p.quantity || 0,
          p.unit || 'PCS',
          p.minStockLevel || 0,
          JSON.stringify(Array.isArray(p.priceTiers) ? p.priceTiers : []),
          p.createdAt || now,
          p.updatedAt || now,
          p.deleted || false
        ]
      );
      break;

    case 'STOCK_MOVEMENT':
      await pool.query(
        `INSERT INTO stock_movements (id, shop_id, product_id, type, quantity, reason, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [entityId, shopId, p.productId || '', p.type || 'RESTOCK', p.quantity || 0, p.reason || null, p.createdAt || now]
      );
      break;

    case 'CUSTOMER':
      await pool.query(
        `INSERT INTO customers (id, shop_id, name, mobile_number, address, total_purchase_paise, outstanding_due_paise, created_at, updated_at, deleted)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           mobile_number = EXCLUDED.mobile_number,
           address = EXCLUDED.address,
           total_purchase_paise = EXCLUDED.total_purchase_paise,
           outstanding_due_paise = EXCLUDED.outstanding_due_paise,
           updated_at = EXCLUDED.updated_at,
           deleted = EXCLUDED.deleted`,
        [
          entityId,
          shopId,
          p.name || 'Customer',
          p.mobileNumber || '',
          p.address || null,
          p.totalPurchasePaise || 0,
          p.outstandingDuePaise || 0,
          p.createdAt || now,
          p.updatedAt || now,
          p.deleted || false
        ]
      );
      break;

    case 'BILL':
      if (op.operationType === 'DELETE') {
        await pool.query('DELETE FROM payments WHERE bill_id = $1 AND shop_id = $2', [entityId, shopId]);
        await pool.query('DELETE FROM returns WHERE bill_id = $1 AND shop_id = $2', [entityId, shopId]);
        await pool.query('DELETE FROM bills WHERE id = $1 AND shop_id = $2', [entityId, shopId]);
      } else {
        await pool.query(
          `INSERT INTO bills (id, shop_id, bill_number, customer_id, customer_name_snapshot, customer_mobile_snapshot, subtotal_paise, discount_paise, round_off_paise, grand_total_paise, paid_amount_paise, received_amount_paise, change_returned_paise, pending_amount_paise, payment_method, split_payments, payment_status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
           ON CONFLICT (id) DO UPDATE SET
             customer_id = EXCLUDED.customer_id,
             customer_name_snapshot = EXCLUDED.customer_name_snapshot,
             customer_mobile_snapshot = EXCLUDED.customer_mobile_snapshot,
             subtotal_paise = EXCLUDED.subtotal_paise,
             discount_paise = EXCLUDED.discount_paise,
             round_off_paise = EXCLUDED.round_off_paise,
             grand_total_paise = EXCLUDED.grand_total_paise,
             paid_amount_paise = EXCLUDED.paid_amount_paise,
             received_amount_paise = EXCLUDED.received_amount_paise,
             change_returned_paise = EXCLUDED.change_returned_paise,
             pending_amount_paise = EXCLUDED.pending_amount_paise,
             payment_method = EXCLUDED.payment_method,
             split_payments = EXCLUDED.split_payments,
             payment_status = EXCLUDED.payment_status,
             updated_at = EXCLUDED.updated_at`,
          [
            entityId,
            shopId,
            p.billNumber || '',
            p.customerId || null,
            p.customerNameSnapshot || 'Walk-in Customer',
            p.customerMobileSnapshot || '',
            p.subtotalPaise || 0,
            p.discountPaise || 0,
            p.roundOffPaise || 0,
            p.grandTotalPaise || 0,
            p.paidAmountPaise || 0,
            p.receivedAmountPaise || 0,
            p.changeReturnedPaise || 0,
            p.pendingAmountPaise || 0,
            p.paymentMethod || 'CASH',
            p.splitPayments ? JSON.stringify(p.splitPayments) : null,
            p.paymentStatus || 'PAID',
            p.createdAt || now,
            p.updatedAt || now
          ]
        );
      }
      break;

    case 'BILL_ITEM':
      if (op.operationType === 'DELETE') {
        await pool.query('DELETE FROM bill_items WHERE id = $1 AND shop_id = $2', [entityId, shopId]);
      } else {
        await pool.query(
          `INSERT INTO bill_items (id, shop_id, bill_id, product_id, product_name_snapshot, quantity, unit, selling_price_paise, buying_price_paise, subtotal_paise)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (id) DO UPDATE SET
             quantity = EXCLUDED.quantity,
             unit = EXCLUDED.unit,
             selling_price_paise = EXCLUDED.selling_price_paise,
             buying_price_paise = EXCLUDED.buying_price_paise,
             subtotal_paise = EXCLUDED.subtotal_paise`,
          [
            entityId,
            shopId,
            p.billId || '',
            p.productId || '',
            p.productNameSnapshot || 'Item',
            p.quantity || 0,
            p.unit || 'PCS',
            p.sellingPricePaise || 0,
            p.buyingPricePaise || 0,
            p.subtotalPaise || 0
          ]
        );
      }
      break;

    case 'PAYMENT':
      if (op.operationType === 'DELETE') {
        await pool.query('DELETE FROM payments WHERE id = $1 AND shop_id = $2', [entityId, shopId]);
      } else {
        await pool.query(
          `INSERT INTO payments (id, shop_id, bill_id, customer_id, amount_paise, payment_method, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (id) DO NOTHING`,
          [entityId, shopId, p.billId || null, p.customerId || null, p.amountPaise || 0, p.paymentMethod || 'CASH', p.createdAt || now]
        );
      }
      break;

    case 'RETURN':
      if (op.operationType === 'DELETE') {
        await pool.query('DELETE FROM returns WHERE id = $1 AND shop_id = $2', [entityId, shopId]);
      } else {
        await pool.query(
          `INSERT INTO returns (id, shop_id, bill_id, bill_item_id, product_id, quantity_returned, refund_amount_paise, stock_restored, reason, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (id) DO NOTHING`,
          [
            entityId,
            shopId,
            p.billId || '',
            p.billItemId || '',
            p.productId || '',
            p.quantityReturned || 0,
            p.refundAmountPaise || 0,
            p.stockRestored !== undefined ? p.stockRestored : true,
            p.reason || null,
            p.createdAt || now
          ]
        );
      }
      break;

    case 'SUPPLIER':
      await pool.query(
        `INSERT INTO suppliers (id, shop_id, name, mobile_number, address, total_purchase_paise, outstanding_payable_paise, created_at, updated_at, deleted)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           mobile_number = EXCLUDED.mobile_number,
           address = EXCLUDED.address,
           total_purchase_paise = EXCLUDED.total_purchase_paise,
           outstanding_payable_paise = EXCLUDED.outstanding_payable_paise,
           updated_at = EXCLUDED.updated_at,
           deleted = EXCLUDED.deleted`,
        [
          entityId,
          shopId,
          p.name || 'Supplier',
          p.mobileNumber || '',
          p.address || null,
          p.totalPurchasePaise || 0,
          p.outstandingPayablePaise || 0,
          p.createdAt || now,
          p.updatedAt || now,
          op.operationType === 'DELETE' ? true : (p.deleted || false)
        ]
      );
      break;

    case 'PURCHASE_BILL':
      if (op.operationType === 'DELETE') {
        await pool.query('DELETE FROM supplier_payments WHERE purchase_bill_id = $1 AND shop_id = $2', [entityId, shopId]);
        await pool.query('DELETE FROM purchase_bills WHERE id = $1 AND shop_id = $2', [entityId, shopId]);
      } else {
        await pool.query(
          `INSERT INTO purchase_bills (id, shop_id, purchase_number, supplier_id, supplier_name_snapshot, items, total_amount_paise, paid_amount_paise, pending_amount_paise, payment_method, payment_status, notes, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (id) DO UPDATE SET
             supplier_id = EXCLUDED.supplier_id,
             supplier_name_snapshot = EXCLUDED.supplier_name_snapshot,
             items = EXCLUDED.items,
             total_amount_paise = EXCLUDED.total_amount_paise,
             paid_amount_paise = EXCLUDED.paid_amount_paise,
             pending_amount_paise = EXCLUDED.pending_amount_paise,
             payment_method = EXCLUDED.payment_method,
             payment_status = EXCLUDED.payment_status,
             notes = EXCLUDED.notes,
             updated_at = EXCLUDED.updated_at`,
          [
            entityId,
            shopId,
            p.purchaseNumber || '',
            p.supplierId || '',
            p.supplierNameSnapshot || '',
            JSON.stringify(Array.isArray(p.items) ? p.items : []),
            p.totalAmountPaise || 0,
            p.paidAmountPaise || 0,
            p.pendingAmountPaise || 0,
            p.paymentMethod || 'CASH',
            p.paymentStatus || 'PAID',
            p.notes || null,
            p.createdAt || now,
            p.updatedAt || now
          ]
        );
      }
      break;

    case 'SUPPLIER_PAYMENT':
      if (op.operationType === 'DELETE') {
        await pool.query('DELETE FROM supplier_payments WHERE id = $1 AND shop_id = $2', [entityId, shopId]);
      } else {
        await pool.query(
          `INSERT INTO supplier_payments (id, shop_id, supplier_id, purchase_bill_id, amount_paise, payment_method, notes, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (id) DO NOTHING`,
          [
            entityId,
            shopId,
            p.supplierId || '',
            p.purchaseBillId || null,
            p.amountPaise || 0,
            p.paymentMethod || 'CASH',
            p.notes || null,
            p.createdAt || now
          ]
        );
      }
      break;

    case 'EXPENSE':
      await pool.query(
        `INSERT INTO expenses (id, shop_id, category, title, amount_paise, payment_method, notes, created_at, updated_at, deleted)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET
           category = EXCLUDED.category,
           title = EXCLUDED.title,
           amount_paise = EXCLUDED.amount_paise,
           payment_method = EXCLUDED.payment_method,
           notes = EXCLUDED.notes,
           updated_at = EXCLUDED.updated_at,
           deleted = EXCLUDED.deleted`,
        [
          entityId,
          shopId,
          p.category || 'Other',
          p.title || 'Expense',
          p.amountPaise || 0,
          p.paymentMethod || 'CASH',
          p.notes || null,
          p.createdAt || now,
          p.updatedAt || now,
          op.operationType === 'DELETE' ? true : (p.deleted || false)
        ]
      );
      break;
  }
}

/** Map DB row helpers: PostgreSQL snake_case → camelCase for Android DTOs */
function mapCategoryRow(r: any): any {
  return { id: r.id, shopId: r.shop_id ?? r.shopId, name: r.name, createdAt: r.created_at ?? r.createdAt, updatedAt: r.updated_at ?? r.updatedAt, deleted: r.deleted ?? false };
}
function mapProductRow(r: any): any {
  return {
    id: r.id,
    shopId: r.shop_id ?? r.shopId,
    categoryId: r.category_id ?? r.categoryId,
    name: r.name,
    brand: r.brand ?? null,
    barcode: r.barcode ?? null,
    buyingPricePaise: r.buying_price_paise ?? r.buyingPricePaise ?? 0,
    sellingPricePaise: r.selling_price_paise ?? r.sellingPricePaise ?? 0,
    quantity: r.quantity ?? 0,
    unit: r.unit ?? 'PCS',
    minStockLevel: r.min_stock_level ?? r.minStockLevel ?? 0,
    priceTiers: typeof r.price_tiers === 'string' ? JSON.parse(r.price_tiers) : (r.price_tiers ?? r.priceTiers ?? []),
    createdAt: r.created_at ?? r.createdAt,
    updatedAt: r.updated_at ?? r.updatedAt,
    deleted: r.deleted ?? false
  };
}
function mapStockMovementRow(r: any): any {
  return { id: r.id, shopId: r.shop_id ?? r.shopId, productId: r.product_id ?? r.productId, type: r.type, quantity: r.quantity ?? 0, reason: r.reason ?? null, createdAt: r.created_at ?? r.createdAt };
}
function mapCustomerRow(r: any): any {
  return { id: r.id, shopId: r.shop_id ?? r.shopId, name: r.name, mobileNumber: r.mobile_number ?? r.mobileNumber ?? '', address: r.address ?? null, totalPurchasePaise: r.total_purchase_paise ?? r.totalPurchasePaise ?? 0, outstandingDuePaise: r.outstanding_due_paise ?? r.outstandingDuePaise ?? 0, createdAt: r.created_at ?? r.createdAt, updatedAt: r.updated_at ?? r.updatedAt, deleted: r.deleted ?? false };
}
function mapBillRow(r: any): any {
  const rawSplit = r.split_payments ?? r.splitPayments;
  return {
    id: r.id,
    shopId: r.shop_id ?? r.shopId,
    billNumber: r.bill_number ?? r.billNumber ?? '',
    customerId: r.customer_id ?? r.customerId ?? null,
    customerNameSnapshot: r.customer_name_snapshot ?? r.customerNameSnapshot ?? '',
    customerMobileSnapshot: r.customer_mobile_snapshot ?? r.customerMobileSnapshot ?? '',
    subtotalPaise: r.subtotal_paise ?? r.subtotalPaise ?? 0,
    discountPaise: r.discount_paise ?? r.discountPaise ?? 0,
    roundOffPaise: r.round_off_paise ?? r.roundOffPaise ?? 0,
    grandTotalPaise: r.grand_total_paise ?? r.grandTotalPaise ?? 0,
    paidAmountPaise: r.paid_amount_paise ?? r.paidAmountPaise ?? 0,
    receivedAmountPaise: r.received_amount_paise ?? r.receivedAmountPaise ?? 0,
    changeReturnedPaise: r.change_returned_paise ?? r.changeReturnedPaise ?? 0,
    pendingAmountPaise: r.pending_amount_paise ?? r.pendingAmountPaise ?? 0,
    paymentMethod: r.payment_method ?? r.paymentMethod ?? undefined,
    splitPayments: typeof rawSplit === 'string' ? JSON.parse(rawSplit) : (rawSplit ?? undefined),
    paymentStatus: r.payment_status ?? r.paymentStatus ?? 'PAID',
    createdAt: r.created_at ?? r.createdAt,
    updatedAt: r.updated_at ?? r.updatedAt
  };
}
function mapBillItemRow(r: any): any {
  return { id: r.id, shopId: r.shop_id ?? r.shopId, billId: r.bill_id ?? r.billId, productId: r.product_id ?? r.productId, productNameSnapshot: r.product_name_snapshot ?? r.productNameSnapshot ?? '', quantity: r.quantity ?? 0, unit: r.unit ?? 'PCS', sellingPricePaise: r.selling_price_paise ?? r.sellingPricePaise ?? 0, buyingPricePaise: r.buying_price_paise ?? r.buyingPricePaise ?? 0, subtotalPaise: r.subtotal_paise ?? r.subtotalPaise ?? 0 };
}
function mapPaymentRow(r: any): any {
  return { id: r.id, shopId: r.shop_id ?? r.shopId, billId: r.bill_id ?? r.billId ?? null, customerId: r.customer_id ?? r.customerId ?? null, amountPaise: r.amount_paise ?? r.amountPaise ?? 0, paymentMethod: r.payment_method ?? r.paymentMethod ?? 'CASH', createdAt: r.created_at ?? r.createdAt };
}
function mapReturnRow(r: any): any {
  return { id: r.id, shopId: r.shop_id ?? r.shopId, billId: r.bill_id ?? r.billId, billItemId: r.bill_item_id ?? r.billItemId, productId: r.product_id ?? r.productId, quantityReturned: r.quantity_returned ?? r.quantityReturned ?? 0, refundAmountPaise: r.refund_amount_paise ?? r.refundAmountPaise ?? 0, stockRestored: r.stock_restored ?? r.stockRestored ?? true, reason: r.reason ?? null, createdAt: r.created_at ?? r.createdAt };
}

export async function pullSync(req: AuthenticatedRequest, res: Response) {
  const shopId = req.shopId!;
  const since = parseInt((req.query.since as string) || '0', 10);
  const serverTime = Date.now();

  if (useMemoryDb) {
    const clientShopId = (req.headers['x-shop-id'] as string) || shopId;
    const filterByShopAndSince = (map: Map<string, any>, timeField = 'updatedAt') => {
      const arr: any[] = [];
      for (const v of map.values()) {
        const matchesShop = v.shopId === shopId || v.shopId === clientShopId || v.shopId === 'shop-default-001';
        if (matchesShop && (v[timeField] || v.createdAt || 0) >= since) {
          arr.push({ ...v, shopId: clientShopId });
        }
      }
      return arr;
    };

    return res.json({
      serverTime,
      delta: {
        categories: filterByShopAndSince(memoryDb.categories),
        products: filterByShopAndSince(memoryDb.products),
        stockMovements: filterByShopAndSince(memoryDb.stockMovements, 'createdAt'),
        customers: filterByShopAndSince(memoryDb.customers),
        bills: filterByShopAndSince(memoryDb.bills),
        billItems: filterByShopAndSince(memoryDb.billItems, 'createdAt'),
        payments: filterByShopAndSince(memoryDb.payments, 'createdAt'),
        returns: filterByShopAndSince(memoryDb.returns, 'createdAt'),
        suppliers: filterByShopAndSince(memoryDb.suppliers),
        purchaseBills: filterByShopAndSince(memoryDb.purchaseBills),
        supplierPayments: filterByShopAndSince(memoryDb.supplierPayments, 'createdAt'),
        expenses: filterByShopAndSince(memoryDb.expenses)
      }
    });
  }

  try {
    await ensureCloudSchema();
    const clientShopId = (req.headers['x-shop-id'] as string) || shopId;
    const categories = await pool.query('SELECT * FROM categories WHERE (shop_id = $1 OR shop_id = $2 OR shop_id = \'shop-default-001\') AND updated_at >= $3', [shopId, clientShopId, since]);
    const products = await pool.query('SELECT * FROM products WHERE (shop_id = $1 OR shop_id = $2 OR shop_id = \'shop-default-001\') AND updated_at >= $3', [shopId, clientShopId, since]);
    const stockMovements = await pool.query('SELECT * FROM stock_movements WHERE (shop_id = $1 OR shop_id = $2 OR shop_id = \'shop-default-001\') AND created_at >= $3', [shopId, clientShopId, since]);
    const customers = await pool.query('SELECT * FROM customers WHERE (shop_id = $1 OR shop_id = $2 OR shop_id = \'shop-default-001\') AND updated_at >= $3', [shopId, clientShopId, since]);
    const bills = await pool.query('SELECT * FROM bills WHERE (shop_id = $1 OR shop_id = $2 OR shop_id = \'shop-default-001\') AND updated_at >= $3', [shopId, clientShopId, since]);
    const billItems = await pool.query('SELECT bi.* FROM bill_items bi JOIN bills b ON bi.bill_id = b.id WHERE (b.shop_id = $1 OR b.shop_id = $2 OR b.shop_id = \'shop-default-001\') AND b.updated_at >= $3', [shopId, clientShopId, since]);
    const payments = await pool.query('SELECT * FROM payments WHERE (shop_id = $1 OR shop_id = $2 OR shop_id = \'shop-default-001\') AND created_at >= $3', [shopId, clientShopId, since]);
    const returns = await pool.query('SELECT * FROM returns WHERE (shop_id = $1 OR shop_id = $2 OR shop_id = \'shop-default-001\') AND created_at >= $3', [shopId, clientShopId, since]);

    const safeQuery = async (sql: string, params: any[]) => {
      try {
        return await pool.query(sql, params);
      } catch {
        return { rows: [] as any[] };
      }
    };
    const suppliers = await safeQuery('SELECT * FROM suppliers WHERE (shop_id = $1 OR shop_id = $2 OR shop_id = \'shop-default-001\') AND updated_at >= $3', [shopId, clientShopId, since]);
    const purchaseBills = await safeQuery('SELECT * FROM purchase_bills WHERE (shop_id = $1 OR shop_id = $2 OR shop_id = \'shop-default-001\') AND updated_at >= $3', [shopId, clientShopId, since]);
    const supplierPayments = await safeQuery('SELECT * FROM supplier_payments WHERE (shop_id = $1 OR shop_id = $2 OR shop_id = \'shop-default-001\') AND created_at >= $3', [shopId, clientShopId, since]);
    const expenses = await safeQuery('SELECT * FROM expenses WHERE (shop_id = $1 OR shop_id = $2 OR shop_id = \'shop-default-001\') AND updated_at >= $3', [shopId, clientShopId, since]);

    const mapWithClientShop = (fn: (r: any) => any) => (r: any) => ({ ...fn(r), shopId: clientShopId });

    // Helper to merge memory items not present in DB
    const mergeWithMemory = (dbRows: any[], memMap: Map<string, any>, timeField = 'updatedAt') => {
      const dbIds = new Set(dbRows.map((r: any) => r.id));
      const extra: any[] = [];
      for (const v of memMap.values()) {
        const matchesShop = v.shopId === shopId || v.shopId === clientShopId || v.shopId === 'shop-default-001';
        if (matchesShop && !dbIds.has(v.id) && (v[timeField] || v.createdAt || 0) >= since) {
          extra.push({ ...v, shopId: clientShopId });
        }
      }
      return [...dbRows, ...extra];
    };

    const catList = mergeWithMemory(categories.rows.map(mapWithClientShop(mapCategoryRow)), memoryDb.categories);
    const prodList = mergeWithMemory(products.rows.map(mapWithClientShop(mapProductRow)), memoryDb.products);
    const stockList = mergeWithMemory(stockMovements.rows.map(mapWithClientShop(mapStockMovementRow)), memoryDb.stockMovements, 'createdAt');
    const custList = mergeWithMemory(customers.rows.map(mapWithClientShop(mapCustomerRow)), memoryDb.customers);
    const billList = mergeWithMemory(bills.rows.map(mapWithClientShop(mapBillRow)), memoryDb.bills);
    const billItemList = mergeWithMemory(billItems.rows.map(mapWithClientShop(mapBillItemRow)), memoryDb.billItems, 'createdAt');
    const paymentList = mergeWithMemory(payments.rows.map(mapWithClientShop(mapPaymentRow)), memoryDb.payments, 'createdAt');
    const returnList = mergeWithMemory(returns.rows.map(mapWithClientShop(mapReturnRow)), memoryDb.returns, 'createdAt');
    const supplierList = mergeWithMemory(suppliers.rows.map(mapWithClientShop((r) => ({
      id: r.id,
      shopId: r.shop_id ?? r.shopId,
      name: r.name,
      mobileNumber: r.mobile_number ?? r.mobileNumber ?? '',
      address: r.address ?? null,
      totalPurchasePaise: r.total_purchase_paise ?? r.totalPurchasePaise ?? 0,
      outstandingPayablePaise: r.outstanding_payable_paise ?? r.outstandingPayablePaise ?? 0,
      createdAt: r.created_at ?? r.createdAt,
      updatedAt: r.updated_at ?? r.updatedAt,
      deleted: r.deleted ?? false,
    }))), memoryDb.suppliers);
    const purchaseBillList = mergeWithMemory(purchaseBills.rows.map(mapWithClientShop((r) => ({
      id: r.id,
      shopId: r.shop_id ?? r.shopId,
      purchaseNumber: r.purchase_number ?? r.purchaseNumber ?? '',
      supplierId: r.supplier_id ?? r.supplierId ?? '',
      supplierNameSnapshot: r.supplier_name_snapshot ?? r.supplierNameSnapshot ?? '',
      items: typeof r.items === 'string' ? JSON.parse(r.items) : (r.items ?? []),
      totalAmountPaise: r.total_amount_paise ?? r.totalAmountPaise ?? 0,
      paidAmountPaise: r.paid_amount_paise ?? r.paidAmountPaise ?? 0,
      pendingAmountPaise: r.pending_amount_paise ?? r.pendingAmountPaise ?? 0,
      paymentMethod: r.payment_method ?? r.paymentMethod ?? 'CASH',
      paymentStatus: r.payment_status ?? r.paymentStatus ?? 'PAID',
      notes: r.notes ?? null,
      createdAt: r.created_at ?? r.createdAt,
      updatedAt: r.updated_at ?? r.updatedAt,
    }))), memoryDb.purchaseBills);
    const supplierPaymentList = mergeWithMemory(supplierPayments.rows.map(mapWithClientShop((r) => ({
      id: r.id,
      shopId: r.shop_id ?? r.shopId,
      supplierId: r.supplier_id ?? r.supplierId ?? '',
      purchaseBillId: r.purchase_bill_id ?? r.purchaseBillId ?? null,
      amountPaise: r.amount_paise ?? r.amountPaise ?? 0,
      paymentMethod: r.payment_method ?? r.paymentMethod ?? 'CASH',
      notes: r.notes ?? null,
      createdAt: r.created_at ?? r.createdAt,
    }))), memoryDb.supplierPayments, 'createdAt');
    const expenseList = mergeWithMemory(expenses.rows.map(mapWithClientShop((r) => ({
      id: r.id,
      shopId: r.shop_id ?? r.shopId,
      category: r.category ?? 'Other',
      title: r.title ?? '',
      amountPaise: r.amount_paise ?? r.amountPaise ?? 0,
      paymentMethod: r.payment_method ?? r.paymentMethod ?? 'CASH',
      notes: r.notes ?? null,
      createdAt: r.created_at ?? r.createdAt,
      updatedAt: r.updated_at ?? r.updatedAt,
      deleted: r.deleted ?? false,
    }))), memoryDb.expenses);

    return res.json({
      serverTime,
      delta: {
        categories: catList,
        products: prodList,
        stockMovements: stockList,
        customers: custList,
        bills: billList,
        billItems: billItemList,
        payments: paymentList,
        returns: returnList,
        suppliers: supplierList,
        purchaseBills: purchaseBillList,
        supplierPayments: supplierPaymentList,
        expenses: expenseList
      }
    });
  } catch (err) {
    console.warn('Database error during pull sync, falling back to memory store:', err);
    const clientShopId = (req.headers['x-shop-id'] as string) || shopId;
    const filterByShopAndSince = (map: Map<string, any>, timeField = 'updatedAt') => {
      const arr: any[] = [];
      for (const v of map.values()) {
        const matchesShop = v.shopId === shopId || v.shopId === clientShopId || v.shopId === 'shop-default-001';
        if (matchesShop && (v[timeField] || v.createdAt || 0) >= since) {
          arr.push({ ...v, shopId: clientShopId });
        }
      }
      return arr;
    };

    return res.json({
      serverTime,
      delta: {
        categories: filterByShopAndSince(memoryDb.categories),
        products: filterByShopAndSince(memoryDb.products),
        stockMovements: filterByShopAndSince(memoryDb.stockMovements, 'createdAt'),
        customers: filterByShopAndSince(memoryDb.customers),
        bills: filterByShopAndSince(memoryDb.bills),
        billItems: filterByShopAndSince(memoryDb.billItems, 'createdAt'),
        payments: filterByShopAndSince(memoryDb.payments, 'createdAt'),
        returns: filterByShopAndSince(memoryDb.returns, 'createdAt'),
        suppliers: filterByShopAndSince(memoryDb.suppliers),
        purchaseBills: filterByShopAndSince(memoryDb.purchaseBills),
        supplierPayments: filterByShopAndSince(memoryDb.supplierPayments, 'createdAt'),
        expenses: filterByShopAndSince(memoryDb.expenses)
      }
    });
  }
}

