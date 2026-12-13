import { Shop } from '../types';

export interface PermissionDefinition {
  id: string;
  label: string;
  desc: string;
}

export const AVAILABLE_PERMISSIONS: PermissionDefinition[] = [
  { id: 'BILLING_CREATE', label: 'POS Billing', desc: 'Can process sales and issue invoices' },
  { id: 'BILLING_VIEW', label: 'View Past Bills', desc: 'Can browse invoice history and reprint receipts' },
  { id: 'INVENTORY_ADD', label: 'Add Products', desc: 'Can add new catalog items & inventory' },
  { id: 'INVENTORY_EDIT', label: 'Edit Products & Stock', desc: 'Can update prices, names, and stock levels' },
  { id: 'INVENTORY_DELETE', label: 'Delete Products', desc: 'Can remove products from store catalog' },
  { id: 'CUSTOMERS_MANAGE', label: 'Customers & Khata', desc: 'Can manage customers and record Khata payments' },
  { id: 'PURCHASES_MANAGE', label: 'Suppliers & Purchases', desc: 'Can manage suppliers, purchase bills, and payables' },
  { id: 'EXPENSES_MANAGE', label: 'Expenses & Day Book', desc: 'Can record shop expenses and view cash register' },
  { id: 'REPORTS_VIEW', label: 'View Reports & Analytics', desc: 'Can inspect revenue, margins, and sales stats' },
  { id: 'TEAM_MANAGE', label: 'Manage Staff Members', desc: 'Can invite, edit permissions, or remove staff members' },
];

export const PERMISSION_LABEL_MAP: Record<string, string> = {
  ...Object.fromEntries(AVAILABLE_PERMISSIONS.map((p) => [p.id, p.label])),
  INVENTORY_UPDATE_STOCK: 'Update Stock',
  CUSTOMERS_VIEW: 'View Customers',
  PAYMENTS_VIEW: 'View Payments',
  PAYMENTS_RECORD: 'Record Payments',
  TEAM_EDIT_PERMISSIONS: 'Edit Staff Permissions',
  SHOP_VIEW_SETTINGS: 'View Shop Settings',
};

export function isShopOwner(shop: Shop | null | undefined): boolean {
  if (!shop) return false;
  return (shop.role || '').toUpperCase() === 'OWNER';
}

export function hasShopPermission(shop: Shop | null | undefined, required: string | string[]): boolean {
  if (!shop) return false;
  if (isShopOwner(shop)) return true;

  const perms = shop.permissions || [];
  if (perms.includes('ALL')) return true;

  if (Array.isArray(required)) {
    return required.some((p) => perms.includes(p));
  }
  return perms.includes(required);
}

export const PLATFORM_ADMIN_MOBILE = '8870635581';

export function isPlatformOwnerUser(mobileNumber?: string | null): boolean {
  return (mobileNumber || '').trim() === PLATFORM_ADMIN_MOBILE;
}

export function canAccessTab(shop: Shop | null | undefined, tab: string, userMobile?: string | null): boolean {
  if (!shop) return false;
  switch (tab) {
    case 'dashboard':
    case 'settings':
      return true;
    case 'platform-admin':
      return isPlatformOwnerUser(userMobile);
    case 'billing':
      return hasShopPermission(shop, 'BILLING_CREATE');
    case 'products':
      return hasShopPermission(shop, ['INVENTORY_ADD', 'INVENTORY_EDIT', 'INVENTORY_DELETE', 'INVENTORY_UPDATE_STOCK']);
    case 'customers':
      return hasShopPermission(shop, ['CUSTOMERS_VIEW', 'CUSTOMERS_MANAGE', 'PAYMENTS_RECORD']);
    case 'bills':
      return hasShopPermission(shop, 'BILLING_VIEW');
    case 'purchases':
      return hasShopPermission(shop, 'PURCHASES_MANAGE');
    case 'expenses':
      return hasShopPermission(shop, 'EXPENSES_MANAGE');
    case 'staff':
      return hasShopPermission(shop, ['TEAM_MANAGE', 'TEAM_EDIT_PERMISSIONS']);
    case 'reports':
      return hasShopPermission(shop, 'REPORTS_VIEW');
    default:
      return false;
  }
}
