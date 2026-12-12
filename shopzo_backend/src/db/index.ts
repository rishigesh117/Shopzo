import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const ACTIVE_CLOUD_DB = 'postgresql://shopzo_admin:3feFSiUacri6udSt820m1c8dumWX9bXd@dpg-dbac906i0phs739p3hng-a.oregon-postgres.render.com:5432/shopzo_3ojh';

function sanitizeConnectionString(raw: string): string {
  let clean = (raw || '').trim();
  if (clean.toLowerCase().startsWith('psql ')) {
    clean = clean.slice(5).trim();
  }
  if ((clean.startsWith("'") && clean.endsWith("'")) || (clean.startsWith('"') && clean.endsWith('"'))) {
    clean = clean.slice(1, -1).trim();
  }
  try {
    const parsed = new URL(clean);
    parsed.searchParams.delete('channel_binding');
    parsed.searchParams.delete('sslmode');
    return parsed.toString();
  } catch {
    return clean;
  }
}

let rawConnectionString = process.env.DATABASE_URL || ACTIVE_CLOUD_DB;
if (rawConnectionString.includes('dpg-dail99lg1s2s73fq402g')) {
  rawConnectionString = ACTIVE_CLOUD_DB;
}
const connectionString = sanitizeConnectionString(rawConnectionString);

const isCloudDb = !connectionString.includes('localhost') && !connectionString.includes('127.0.0.1');

export const pool = new Pool({
  connectionString,
  ssl: isCloudDb ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000,
});

export let lastDbError: string | null = null;
export function setLastDbError(err: any) {
  const msg = err?.message || (err ? String(err) : null);
  lastDbError = msg ? msg.replace(/postgresql:\/\/[^@\s]+@/gi, 'postgresql://***@') : null;
}

import fs from 'fs';
import path from 'path';

const DB_FILE = path.resolve(__dirname, '../../shopzo_data.json');

// Persistent In-Memory Database Store for robust offline & multi-device execution
class InMemoryDb {
  users: Map<string, any> = new Map();
  shops: Map<string, any> = new Map();
  staffPermissions: Map<string, any> = new Map(); // key: `${shop_id}:${user_id}`
  categories: Map<string, any> = new Map();
  products: Map<string, any> = new Map();
  stockMovements: Map<string, any> = new Map();
  customers: Map<string, any> = new Map();
  bills: Map<string, any> = new Map();
  billItems: Map<string, any> = new Map();
  payments: Map<string, any> = new Map();
  returns: Map<string, any> = new Map();
  suppliers: Map<string, any> = new Map();
  purchaseBills: Map<string, any> = new Map();
  supplierPayments: Map<string, any> = new Map();
  expenses: Map<string, any> = new Map();
  loginLogs: Array<any> = [];

  constructor() {
    this.loadFromDisk();
    this.seedDefaults();
  }

  saveToDisk() {
    try {
      const data = {
        users: Array.from(this.users.entries()),
        shops: Array.from(this.shops.entries()),
        staffPermissions: Array.from(this.staffPermissions.entries()),
        categories: Array.from(this.categories.entries()),
        products: Array.from(this.products.entries()),
        stockMovements: Array.from(this.stockMovements.entries()),
        customers: Array.from(this.customers.entries()),
        bills: Array.from(this.bills.entries()),
        billItems: Array.from(this.billItems.entries()),
        payments: Array.from(this.payments.entries()),
        returns: Array.from(this.returns.entries()),
        suppliers: Array.from(this.suppliers.entries()),
        purchaseBills: Array.from(this.purchaseBills.entries()),
        supplierPayments: Array.from(this.supplierPayments.entries()),
        expenses: Array.from(this.expenses.entries()),
        loginLogs: this.loginLogs.slice(0, 500),
      };
      fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
    } catch (e) {
      // In serverless read-only disk environments like Vercel, ignore write errors
    }
  }

  loadFromDisk() {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const data = JSON.parse(raw);
        if (data.users) this.users = new Map(data.users);
        if (data.shops) this.shops = new Map(data.shops);
        if (data.staffPermissions) this.staffPermissions = new Map(data.staffPermissions);
        if (data.categories) this.categories = new Map(data.categories);
        if (data.products) this.products = new Map(data.products);
        if (data.stockMovements) this.stockMovements = new Map(data.stockMovements);
        if (data.customers) this.customers = new Map(data.customers);
        if (data.bills) this.bills = new Map(data.bills);
        if (data.billItems) this.billItems = new Map(data.billItems);
        if (data.payments) this.payments = new Map(data.payments);
        if (data.returns) this.returns = new Map(data.returns);
        if (data.suppliers) this.suppliers = new Map(data.suppliers);
        if (data.purchaseBills) this.purchaseBills = new Map(data.purchaseBills);
        if (data.supplierPayments) this.supplierPayments = new Map(data.supplierPayments);
        if (data.expenses) this.expenses = new Map(data.expenses);
        if (Array.isArray(data.loginLogs)) this.loginLogs = data.loginLogs;
      }
    } catch (e) {
      console.warn('Could not load persistent shopzo_data.json:', e);
    }
  }

  seedDefaults() {
    const now = Date.now();
    const userId = 'user-owner-8870635581';
    const shopId = 'shop-default-001';
    // Bcrypt hash for 'Sivaelectricals@117'
    const defaultHash = '$2a$10$3lQyBiZSAfU5ZSFyk3TEguWuP4s6zXfex8wPu8YCFPV53LnGOdK5O';

    if (!this.users.has(userId)) {
      this.users.set(userId, {
        id: userId,
        mobileNumber: '8870635581',
        name: 'Rishi',
        passwordHash: defaultHash,
        createdAt: now,
        updatedAt: now
      });
    }

    if (!this.shops.has(shopId)) {
      this.shops.set(shopId, {
        id: shopId,
        shopCode: 'SZ-5R5SFJ',
        name: 'Siva electricals',
        ownerId: userId,
        ownerName: 'Rishi',
        ownerMobile: '8870635581',
        address: 'Main Bazaar Road',
        createdAt: now,
        updatedAt: now
      });
    }

    const permKey = `${shopId}:${userId}`;
    if (!this.staffPermissions.has(permKey)) {
      this.staffPermissions.set(permKey, {
        id: 'perm-owner-001',
        shopId,
        userId,
        role: 'OWNER',
        permissions: ['ALL'],
        createdAt: now,
        updatedAt: now
      });
    }

    // Demo Test User for seamless verification
    const demoUserId = 'user-demo-9876543210';
    const demoShopId = 'shop-demo-001';
    const demoHash = '$2a$10$s50TJ9JPzGqbqA96QFPc0OqfYBvIt70OLRGv9kOvdS6tV3WR4OlTO'; // Shopzo@123

    if (!this.users.has(demoUserId)) {
      this.users.set(demoUserId, {
        id: demoUserId,
        mobileNumber: '9876543210',
        name: 'Demo Merchant',
        passwordHash: demoHash,
        createdAt: now,
        updatedAt: now
      });
    }

    if (!this.shops.has(demoShopId)) {
      this.shops.set(demoShopId, {
        id: demoShopId,
        shopCode: 'SZ-DEMO1',
        name: 'Demo Supermarket',
        ownerId: demoUserId,
        ownerName: 'Demo Merchant',
        ownerMobile: '9876543210',
        address: '123 Market Street',
        createdAt: now,
        updatedAt: now
      });
    }

    const demoPermKey = `${demoShopId}:${demoUserId}`;
    if (!this.staffPermissions.has(demoPermKey)) {
      this.staffPermissions.set(demoPermKey, {
        id: 'perm-demo-001',
        shopId: demoShopId,
        userId: demoUserId,
        role: 'OWNER',
        permissions: ['ALL'],
        createdAt: now,
        updatedAt: now
      });
    }

    const defaultCategories = [
      { id: 'cat-grocery', name: 'Grocery' },
      { id: 'cat-beverages', name: 'Beverages' },
      { id: 'cat-snacks', name: 'Snacks' },
      { id: 'cat-dairy', name: 'Dairy' },
      { id: 'cat-personal-care', name: 'Personal Care' },
      { id: 'cat-household', name: 'Household' },
      { id: 'cat-stationery', name: 'Stationery' },
      { id: 'cat-fruits-veg', name: 'Fruits & Vegetables' },
      { id: 'cat-cosmetics', name: 'Cosmetics' },
      { id: 'cat-others', name: 'Others' }
    ];

    defaultCategories.forEach(cat => {
      if (!this.categories.has(cat.id)) {
        this.categories.set(cat.id, {
          id: cat.id,
          shopId,
          name: cat.name,
          createdAt: now,
          updatedAt: now,
          deleted: false
        });
      }
    });

    this.saveToDisk();
  }

  clear() {
    this.users.clear();
    this.shops.clear();
    this.staffPermissions.clear();
    this.categories.clear();
    this.products.clear();
    this.stockMovements.clear();
    this.customers.clear();
    this.bills.clear();
    this.billItems.clear();
    this.payments.clear();
    this.returns.clear();
    this.suppliers.clear();
    this.purchaseBills.clear();
    this.supplierPayments.clear();
    this.expenses.clear();
    this.loginLogs = [];
    this.seedDefaults();
    this.saveToDisk();
  }
}

export const memoryDb = new InMemoryDb();
export let useMemoryDb = process.env.NODE_ENV === 'test' || process.env.USE_MEMORY_DB === 'true';

export function setUseMemoryDb(val: boolean) {
  useMemoryDb = val;
}

let schemaEnsurePromise: Promise<void> | null = null;

/** Idempotently creates new tables and columns in PostgreSQL on cloud cold starts. */
export async function ensureCloudSchema(): Promise<void> {
  if (useMemoryDb) return;
  if (schemaEnsurePromise) return schemaEnsurePromise;

  schemaEnsurePromise = (async () => {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
          id VARCHAR(64) PRIMARY KEY,
          mobile_number VARCHAR(20) UNIQUE NOT NULL,
          password_hash VARCHAR(255) NOT NULL,
          name VARCHAR(100) NOT NULL,
          login_count INT NOT NULL DEFAULT 0,
          last_login_at BIGINT,
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS shops (
          id VARCHAR(64) PRIMARY KEY,
          shop_code VARCHAR(20) UNIQUE NOT NULL,
          name VARCHAR(100) NOT NULL,
          owner_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          address VARCHAR(255),
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS staff_permissions (
          id VARCHAR(64) PRIMARY KEY,
          shop_id VARCHAR(64) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          role VARCHAR(20) NOT NULL DEFAULT 'STAFF',
          permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL,
          CONSTRAINT uk_shop_user UNIQUE (shop_id, user_id)
        );

        CREATE TABLE IF NOT EXISTS categories (
          id VARCHAR(64) PRIMARY KEY,
          shop_id VARCHAR(64) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          name VARCHAR(100) NOT NULL,
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL,
          deleted BOOLEAN NOT NULL DEFAULT FALSE
        );

        CREATE TABLE IF NOT EXISTS products (
          id VARCHAR(64) PRIMARY KEY,
          shop_id VARCHAR(64) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          category_id VARCHAR(64) NOT NULL,
          name VARCHAR(100) NOT NULL,
          brand VARCHAR(100),
          barcode VARCHAR(100),
          buying_price_paise BIGINT NOT NULL DEFAULT 0,
          selling_price_paise BIGINT NOT NULL DEFAULT 0,
          quantity NUMERIC(12, 3) NOT NULL DEFAULT 0,
          unit VARCHAR(20) NOT NULL DEFAULT 'PCS',
          min_stock_level NUMERIC(12, 3) NOT NULL DEFAULT 0,
          price_tiers JSONB DEFAULT '[]'::jsonb,
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL,
          deleted BOOLEAN NOT NULL DEFAULT FALSE
        );

        CREATE TABLE IF NOT EXISTS customers (
          id VARCHAR(64) PRIMARY KEY,
          shop_id VARCHAR(64) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          name VARCHAR(100) NOT NULL,
          mobile_number VARCHAR(20) NOT NULL,
          address VARCHAR(255),
          total_purchase_paise BIGINT NOT NULL DEFAULT 0,
          outstanding_due_paise BIGINT NOT NULL DEFAULT 0,
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL,
          deleted BOOLEAN NOT NULL DEFAULT FALSE
        );

        CREATE TABLE IF NOT EXISTS bills (
          id VARCHAR(64) PRIMARY KEY,
          shop_id VARCHAR(64) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          bill_number VARCHAR(50) NOT NULL,
          customer_id VARCHAR(64),
          customer_name_snapshot VARCHAR(100) NOT NULL DEFAULT 'Walk-in Customer',
          customer_mobile_snapshot VARCHAR(20) NOT NULL DEFAULT '',
          subtotal_paise BIGINT NOT NULL DEFAULT 0,
          discount_paise BIGINT NOT NULL DEFAULT 0,
          round_off_paise BIGINT NOT NULL DEFAULT 0,
          grand_total_paise BIGINT NOT NULL DEFAULT 0,
          paid_amount_paise BIGINT NOT NULL DEFAULT 0,
          received_amount_paise BIGINT NOT NULL DEFAULT 0,
          change_returned_paise BIGINT NOT NULL DEFAULT 0,
          pending_amount_paise BIGINT NOT NULL DEFAULT 0,
          payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH',
          split_payments JSONB,
          payment_status VARCHAR(20) NOT NULL DEFAULT 'PAID',
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL,
          CONSTRAINT uk_shop_bill_number UNIQUE (shop_id, bill_number)
        );

        CREATE TABLE IF NOT EXISTS bill_items (
          id VARCHAR(64) PRIMARY KEY,
          shop_id VARCHAR(64) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          bill_id VARCHAR(64) NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
          product_id VARCHAR(64) NOT NULL,
          product_name_snapshot VARCHAR(100) NOT NULL,
          quantity NUMERIC(12, 3) NOT NULL,
          unit VARCHAR(20) NOT NULL,
          selling_price_paise BIGINT NOT NULL,
          buying_price_paise BIGINT NOT NULL,
          subtotal_paise BIGINT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS payments (
          id VARCHAR(64) PRIMARY KEY,
          shop_id VARCHAR(64) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          bill_id VARCHAR(64),
          customer_id VARCHAR(64),
          amount_paise BIGINT NOT NULL,
          payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH',
          created_at BIGINT NOT NULL
        );

        ALTER TABLE users ADD COLUMN IF NOT EXISTS login_count INT NOT NULL DEFAULT 0;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at BIGINT;
        ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode VARCHAR(100);
        ALTER TABLE products ADD COLUMN IF NOT EXISTS price_tiers JSONB DEFAULT '[]'::jsonb;
        ALTER TABLE bills ADD COLUMN IF NOT EXISTS discount_paise BIGINT NOT NULL DEFAULT 0;
        ALTER TABLE bills ADD COLUMN IF NOT EXISTS round_off_paise BIGINT NOT NULL DEFAULT 0;
        ALTER TABLE bills ADD COLUMN IF NOT EXISTS received_amount_paise BIGINT NOT NULL DEFAULT 0;
        ALTER TABLE bills ADD COLUMN IF NOT EXISTS change_returned_paise BIGINT NOT NULL DEFAULT 0;
        ALTER TABLE bills ADD COLUMN IF NOT EXISTS payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH';
        ALTER TABLE bills ADD COLUMN IF NOT EXISTS split_payments JSONB;

        CREATE TABLE IF NOT EXISTS stock_movements (
          id VARCHAR(64) PRIMARY KEY,
          shop_id VARCHAR(64) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          product_id VARCHAR(64) NOT NULL,
          type VARCHAR(20) NOT NULL,
          quantity NUMERIC(12, 3) NOT NULL,
          reason VARCHAR(255),
          created_at BIGINT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS returns (
          id VARCHAR(64) PRIMARY KEY,
          shop_id VARCHAR(64) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          bill_id VARCHAR(64) NOT NULL,
          bill_item_id VARCHAR(64) NOT NULL,
          product_id VARCHAR(64) NOT NULL,
          quantity_returned NUMERIC(12, 3) NOT NULL,
          refund_amount_paise BIGINT NOT NULL,
          stock_restored BOOLEAN NOT NULL DEFAULT TRUE,
          reason VARCHAR(255),
          created_at BIGINT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS suppliers (
          id VARCHAR(64) PRIMARY KEY,
          shop_id VARCHAR(64) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          name VARCHAR(100) NOT NULL,
          mobile_number VARCHAR(20) NOT NULL DEFAULT '',
          address VARCHAR(255),
          total_purchase_paise BIGINT NOT NULL DEFAULT 0,
          outstanding_payable_paise BIGINT NOT NULL DEFAULT 0,
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL,
          deleted BOOLEAN NOT NULL DEFAULT FALSE
        );

        CREATE TABLE IF NOT EXISTS purchase_bills (
          id VARCHAR(64) PRIMARY KEY,
          shop_id VARCHAR(64) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          purchase_number VARCHAR(50) NOT NULL,
          supplier_id VARCHAR(64) NOT NULL,
          supplier_name_snapshot VARCHAR(100) NOT NULL DEFAULT '',
          items JSONB NOT NULL DEFAULT '[]'::jsonb,
          total_amount_paise BIGINT NOT NULL DEFAULT 0,
          paid_amount_paise BIGINT NOT NULL DEFAULT 0,
          pending_amount_paise BIGINT NOT NULL DEFAULT 0,
          payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH',
          payment_status VARCHAR(20) NOT NULL DEFAULT 'PAID',
          notes VARCHAR(255),
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS supplier_payments (
          id VARCHAR(64) PRIMARY KEY,
          shop_id VARCHAR(64) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          supplier_id VARCHAR(64) NOT NULL,
          purchase_bill_id VARCHAR(64),
          amount_paise BIGINT NOT NULL,
          payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH',
          notes VARCHAR(255),
          created_at BIGINT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS expenses (
          id VARCHAR(64) PRIMARY KEY,
          shop_id VARCHAR(64) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          category VARCHAR(50) NOT NULL,
          title VARCHAR(150) NOT NULL,
          amount_paise BIGINT NOT NULL,
          payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH',
          notes VARCHAR(255),
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL,
          deleted BOOLEAN NOT NULL DEFAULT FALSE
        );

        CREATE TABLE IF NOT EXISTS login_logs (
          id VARCHAR(64) PRIMARY KEY,
          user_id VARCHAR(64) NOT NULL,
          mobile_number VARCHAR(20) NOT NULL,
          name VARCHAR(100) NOT NULL,
          role_summary VARCHAR(50) NOT NULL DEFAULT 'OWNER',
          shop_count INT NOT NULL DEFAULT 0,
          source VARCHAR(20) NOT NULL DEFAULT 'web',
          created_at BIGINT NOT NULL
        );

        INSERT INTO users (id, mobile_number, password_hash, name, created_at, updated_at)
        VALUES
          ('user-owner-8870635581', '8870635581', '$2a$10$3lQyBiZSAfU5ZSFyk3TEguWuP4s6zXfex8wPu8YCFPV53LnGOdK5O', 'Rishi', EXTRACT(EPOCH FROM NOW())::BIGINT * 1000, EXTRACT(EPOCH FROM NOW())::BIGINT * 1000),
          ('user-demo-9876543210', '9876543210', '$2a$10$s50TJ9JPzGqbqA96QFPc0OqfYBvIt70OLRGv9kOvdS6tV3WR4OlTO', 'Demo Merchant', EXTRACT(EPOCH FROM NOW())::BIGINT * 1000, EXTRACT(EPOCH FROM NOW())::BIGINT * 1000)
        ON CONFLICT DO NOTHING;

        INSERT INTO shops (id, shop_code, name, owner_id, address, created_at, updated_at)
        VALUES
          ('shop-default-001', 'SZ-5R5SFJ', 'Siva electricals', 'user-owner-8870635581', 'Main Bazaar Road', EXTRACT(EPOCH FROM NOW())::BIGINT * 1000, EXTRACT(EPOCH FROM NOW())::BIGINT * 1000),
          ('shop-demo-001', 'SZ-DEMO1', 'Demo Supermarket', 'user-demo-9876543210', '123 Market Street', EXTRACT(EPOCH FROM NOW())::BIGINT * 1000, EXTRACT(EPOCH FROM NOW())::BIGINT * 1000)
        ON CONFLICT DO NOTHING;

        INSERT INTO staff_permissions (id, shop_id, user_id, role, permissions, created_at, updated_at)
        VALUES
          ('perm-owner-001', 'shop-default-001', 'user-owner-8870635581', 'OWNER', '["ALL"]'::jsonb, EXTRACT(EPOCH FROM NOW())::BIGINT * 1000, EXTRACT(EPOCH FROM NOW())::BIGINT * 1000),
          ('perm-demo-001', 'shop-demo-001', 'user-demo-9876543210', 'OWNER', '["ALL"]'::jsonb, EXTRACT(EPOCH FROM NOW())::BIGINT * 1000, EXTRACT(EPOCH FROM NOW())::BIGINT * 1000)
        ON CONFLICT DO NOTHING;
      `);
    } catch (err: any) {
      schemaEnsurePromise = null;
      setLastDbError(err);
      console.warn('Cloud schema migration skipped/failed:', err?.message || err);
    }
  })();

  return schemaEnsurePromise;
}

// Probe PostgreSQL once on startup so unreachable DBs switch to disk-backed memoryDb immediately
if (!useMemoryDb) {
  pool.query('SELECT 1')
    .then(() => {
      setLastDbError(null);
      return ensureCloudSchema();
    })
    .catch((err) => {
      setLastDbError(err);
      console.warn('PostgreSQL unavailable at startup, using persistent memoryDb:', err?.message || err);
      setUseMemoryDb(true);
    });
}

export async function query(text: string, params: any[] = []): Promise<{ rows: any[] }> {
  if (useMemoryDb) {
    return { rows: [] };
  }
  try {
    const client = await pool.connect();
    try {
      const res = await client.query(text, params);
      return res;
    } finally {
      client.release();
    }
  } catch (err) {
    console.warn('PostgreSQL query error, switching to in-memory fallback:', err);
    setUseMemoryDb(true);
    return { rows: [] };
  }
}
