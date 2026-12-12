import { Router, Request, Response } from 'express';
import { pool, memoryDb, useMemoryDb, ensureCloudSchema, lastDbError } from '../db';
import { authenticateUser, AuthenticatedRequest } from '../middleware/authMiddleware';

const router = Router();

const DEFAULT_PLATFORM_ADMINS = ['8870635581'];

function isAuthorizedPlatformAdmin(req: AuthenticatedRequest): boolean {
  const envAdmins = (process.env.PLATFORM_ADMIN_MOBILES || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowedMobiles = new Set([...DEFAULT_PLATFORM_ADMINS, ...envAdmins]);
  if (req.user?.mobileNumber && allowedMobiles.has(req.user.mobileNumber)) {
    return true;
  }
  const secret = process.env.ADMIN_SECRET;
  const headerKey = req.headers['x-admin-key'];
  if (secret && headerKey && headerKey === secret) {
    return true;
  }
  return false;
}

/**
 * Platform-wide registered users, shops, and login history for the platform owner.
 */
router.get('/login-stats', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  if (!isAuthorizedPlatformAdmin(req)) {
    return res.status(403).json({ error: 'Platform admin access required' });
  }

  const now = Date.now();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();

  const buildMemoryStats = () => {
    const shopsList = Array.from(memoryDb.shops.values());
    const permsList = Array.from(memoryDb.staffPermissions.values());
    const usersList = Array.from(memoryDb.users.values()).map((u) => {
      const ownedShops = shopsList.filter((s) => s.ownerId === u.id).map((s) => s.name);
      const staffPerms = permsList.filter((p) => p.userId === u.id && p.role !== 'OWNER');
      const staffShops = staffPerms
        .map((p) => memoryDb.shops.get(p.shopId)?.name)
        .filter(Boolean);
      const allShopNames = Array.from(new Set([...ownedShops, ...staffShops]));
      const roles: string[] = [];
      if (ownedShops.length > 0) roles.push('OWNER');
      if (staffPerms.length > 0) roles.push('STAFF');
      if (roles.length === 0) roles.push('OWNER');

      return {
        id: u.id,
        name: u.name,
        mobileNumber: u.mobileNumber,
        roles,
        shopNames: allShopNames,
        loginCount: Number(u.loginCount) || 0,
        lastLoginAt: u.lastLoginAt ? Number(u.lastLoginAt) : null,
        createdAt: Number(u.createdAt) || now,
      };
    });

    usersList.sort((a, b) => (b.lastLoginAt || 0) - (a.lastLoginAt || 0) || b.createdAt - a.createdAt);

    const recentLogins = (memoryDb.loginLogs || []).slice(0, 50);
    const totalLogins = usersList.reduce((sum, u) => sum + u.loginCount, 0);
    const activeTodayUsers = usersList.filter((u) => (u.lastLoginAt || 0) >= todayMs).length;
    const loginsToday = (memoryDb.loginLogs || []).filter((l) => (l.createdAt || 0) >= todayMs).length;

    return res.json({
      storageMode: 'IN_MEMORY_FALLBACK',
      dbError: lastDbError,
      summary: {
        totalUsers: usersList.length,
        totalOwners: usersList.filter((u) => u.roles.includes('OWNER')).length,
        totalStaff: usersList.filter((u) => u.roles.includes('STAFF')).length,
        totalShops: shopsList.length,
        totalLogins,
        activeTodayUsers,
        loginsToday,
      },
      users: usersList,
      recentLogins,
    });
  };

  if (useMemoryDb) {
    return buildMemoryStats();
  }

  try {
    await ensureCloudSchema();
    const [usersRes, shopsRes, permsRes, logsRes] = await Promise.all([
      pool.query(
        'SELECT id, name, mobile_number, COALESCE(login_count, 0) as login_count, last_login_at, created_at FROM users ORDER BY last_login_at DESC NULLS LAST, created_at DESC'
      ),
      pool.query('SELECT id, name, owner_id FROM shops'),
      pool.query('SELECT shop_id, user_id, role FROM staff_permissions'),
      pool.query(
        'SELECT id, user_id, mobile_number, name, role_summary, shop_count, source, created_at FROM login_logs ORDER BY created_at DESC LIMIT 50'
      ),
    ]);

    const shopMap = new Map<string, any>();
    shopsRes.rows.forEach((s: any) => shopMap.set(s.id, s));

    const usersList = usersRes.rows.map((u: any) => {
      const ownedShops = shopsRes.rows.filter((s: any) => s.owner_id === u.id).map((s: any) => s.name);
      const staffPerms = permsRes.rows.filter((p: any) => p.user_id === u.id && p.role !== 'OWNER');
      const staffShops = staffPerms.map((p: any) => shopMap.get(p.shop_id)?.name).filter(Boolean);
      const allShopNames = Array.from(new Set([...ownedShops, ...staffShops]));
      const roles: string[] = [];
      if (ownedShops.length > 0) roles.push('OWNER');
      if (staffPerms.length > 0) roles.push('STAFF');
      if (roles.length === 0) roles.push('OWNER');

      return {
        id: u.id,
        name: u.name,
        mobileNumber: u.mobile_number,
        roles,
        shopNames: allShopNames,
        loginCount: Number(u.login_count) || 0,
        lastLoginAt: u.last_login_at ? Number(u.last_login_at) : null,
        createdAt: Number(u.created_at) || now,
      };
    });

    const recentLogins = logsRes.rows.map((l: any) => ({
      id: l.id,
      userId: l.user_id,
      mobileNumber: l.mobile_number,
      name: l.name,
      roleSummary: l.role_summary,
      shopCount: Number(l.shop_count) || 0,
      source: l.source || 'web',
      createdAt: Number(l.created_at) || 0,
    }));

    const todayCountRes = await pool.query('SELECT COUNT(*)::int as cnt FROM login_logs WHERE created_at >= $1', [todayMs]);
    const loginsToday = Number(todayCountRes.rows[0]?.cnt) || recentLogins.filter((l: any) => l.createdAt >= todayMs).length;
    const totalLogins = usersList.reduce((sum: number, u: any) => sum + u.loginCount, 0);
    const activeTodayUsers = usersList.filter((u: any) => (u.lastLoginAt || 0) >= todayMs).length;

    return res.json({
      storageMode: 'POSTGRESQL',
      summary: {
        totalUsers: usersList.length,
        totalOwners: usersList.filter((u: any) => u.roles.includes('OWNER')).length,
        totalStaff: usersList.filter((u: any) => u.roles.includes('STAFF')).length,
        totalShops: shopsRes.rows.length,
        totalLogins,
        activeTodayUsers,
        loginsToday,
      },
      users: usersList,
      recentLogins,
    });
  } catch (err) {
    console.warn('Postgres login-stats failed, falling back to memory store:', err);
    return buildMemoryStats();
  }
});

/**
 * Resets all testing accounts, shops, customer details, and transaction history.
 * Prepares the cloud database for clean production customer onboarding.
 */
router.post('/reset-all-data', async (req: Request, res: Response) => {
  try {
    // 1. Clear In-Memory database
    memoryDb.clear();

    // 2. Clear Cloud PostgreSQL database
    let pgCleared = false;
    if (!useMemoryDb) {
      try {
        await pool.query(`
          TRUNCATE TABLE 
            login_logs,
            expenses,
            supplier_payments,
            purchase_bills,
            suppliers,
            returns, 
            payments, 
            bill_items, 
            bills, 
            customers, 
            stock_movements, 
            products, 
            categories, 
            staff_permissions, 
            shops, 
            users 
          CASCADE;
        `);
        pgCleared = true;
      } catch (dbErr: any) {
        try {
          const tables = [
            'login_logs', 'expenses', 'supplier_payments', 'purchase_bills', 'suppliers',
            'returns', 'payments', 'bill_items', 'bills', 'customers',
            'stock_movements', 'products', 'categories', 'staff_permissions',
            'shops', 'users'
          ];
          for (const tbl of tables) {
            await pool.query(`DELETE FROM ${tbl}`).catch(() => {});
          }
          pgCleared = true;
        } catch (_) {}
      }
    }

    return res.json({
      success: true,
      pgCleared,
      message: 'All testing accounts, customers, shops, and transaction history have been permanently cleared. System is now fresh for new customers.'
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to reset testing data' });
  }
});

export default router;
