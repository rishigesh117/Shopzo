import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { AuthenticatedRequest } from '../middleware/authMiddleware';
import { generateShopCode } from '../utils/auth';
import { pool, memoryDb, useMemoryDb, setUseMemoryDb } from '../db';

/** Map a raw PostgreSQL shop row (snake_case) to camelCase for the Android client */
function mapShopRow(row: any): any {
  return {
    id: row.id,
    shopCode: row.shop_code ?? row.shopCode ?? '',
    name: row.name,
    ownerId: row.owner_id ?? row.ownerId ?? '',
    ownerName: row.owner_name ?? row.ownerName ?? '',
    ownerMobile: row.owner_mobile ?? row.ownerMobile ?? '',
    address: row.address ?? null,
    createdAt: row.created_at ?? row.createdAt ?? null,
    updatedAt: row.updated_at ?? row.updatedAt ?? null,
    role: row.role ?? null,
    permissions: typeof row.permissions === 'string'
      ? JSON.parse(row.permissions)
      : (row.permissions ?? (row.role === 'OWNER' ? ['ALL'] : undefined)),
  };
}

export async function createShop(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { name, address } = req.body;
  if (!name || name.trim().length === 0) {
    return res.status(400).json({ error: 'Shop name is required' });
  }

  const shopId = uuidv4();
  const shopCode = generateShopCode();
  const now = Date.now();

  if (useMemoryDb) {
    const shop = {
      id: shopId,
      shopCode,
      name: name.trim(),
      address: address ? address.trim() : null,
      ownerId: req.user.userId,
      createdAt: now,
      updatedAt: now
    };
    memoryDb.shops.set(shopId, shop);

    // Also add owner entry to staffPermissions
    const permId = uuidv4();
    memoryDb.staffPermissions.set(`${shopId}:${req.user.userId}`, {
      id: permId,
      shopId,
      userId: req.user.userId,
      role: 'OWNER',
      permissions: ['ALL'],
      createdAt: now,
      updatedAt: now
    });

    // Seed 10 default categories for the new shop
    const defaultCategories = [
      { id: `cat-grocery-${shopId}`, name: 'Grocery' },
      { id: `cat-beverages-${shopId}`, name: 'Beverages' },
      { id: `cat-snacks-${shopId}`, name: 'Snacks' },
      { id: `cat-dairy-${shopId}`, name: 'Dairy' },
      { id: `cat-personal-care-${shopId}`, name: 'Personal Care' },
      { id: `cat-household-${shopId}`, name: 'Household' },
      { id: `cat-stationery-${shopId}`, name: 'Stationery' },
      { id: `cat-fruits-veg-${shopId}`, name: 'Fruits & Vegetables' },
      { id: `cat-cosmetics-${shopId}`, name: 'Cosmetics' },
      { id: `cat-others-${shopId}`, name: 'Others' }
    ];
    defaultCategories.forEach(cat => {
      memoryDb.categories.set(cat.id, {
        id: cat.id,
        shopId,
        name: cat.name,
        createdAt: now,
        updatedAt: now,
        deleted: false
      });
    });

    memoryDb.saveToDisk();

    return res.status(201).json({
      shop: {
        id: shopId,
        shopCode,
        name: name.trim(),
        address: address ? address.trim() : null,
        ownerId: req.user.userId,
        ownerName: req.user.name,
        ownerMobile: req.user.mobileNumber,
        createdAt: now,
        updatedAt: now
      }
    });
  }

  try {
    await pool.query(
      'INSERT INTO shops (id, shop_code, name, owner_id, address, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [shopId, shopCode, name.trim(), req.user.userId, address ? address.trim() : null, now, now]
    );

    const permId = uuidv4();
    await pool.query(
      'INSERT INTO staff_permissions (id, shop_id, user_id, role, permissions, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [permId, shopId, req.user.userId, 'OWNER', JSON.stringify(['ALL']), now, now]
    );

    const defaultCategories = [
      { id: `cat-grocery-${shopId}`, name: 'Grocery' },
      { id: `cat-beverages-${shopId}`, name: 'Beverages' },
      { id: `cat-snacks-${shopId}`, name: 'Snacks' },
      { id: `cat-dairy-${shopId}`, name: 'Dairy' },
      { id: `cat-personal-care-${shopId}`, name: 'Personal Care' },
      { id: `cat-household-${shopId}`, name: 'Household' },
      { id: `cat-stationery-${shopId}`, name: 'Stationery' },
      { id: `cat-fruits-veg-${shopId}`, name: 'Fruits & Vegetables' },
      { id: `cat-cosmetics-${shopId}`, name: 'Cosmetics' },
      { id: `cat-others-${shopId}`, name: 'Others' }
    ];
    for (const cat of defaultCategories) {
      await pool.query(
        'INSERT INTO categories (id, shop_id, name, created_at, updated_at, deleted) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING',
        [cat.id, shopId, cat.name, now, now, false]
      );
    }

    return res.status(201).json({
      shop: {
        id: shopId,
        shopCode,
        name: name.trim(),
        address,
        ownerId: req.user.userId,
        ownerName: req.user.name,
        ownerMobile: req.user.mobileNumber,
        createdAt: now,
        updatedAt: now
      }
    });
  } catch (err) {
    console.warn('Database error in createShop, falling back to memory store:', err);
    setUseMemoryDb(true);
    const shop = {
      id: shopId,
      shopCode,
      name: name.trim(),
      address: address ? address.trim() : null,
      ownerId: req.user.userId,
      createdAt: now,
      updatedAt: now
    };
    memoryDb.shops.set(shopId, shop);
    memoryDb.saveToDisk();
    return res.status(201).json({
      shop: {
        ...shop,
        ownerName: req.user.name,
        ownerMobile: req.user.mobileNumber
      }
    });
  }
}

export async function getMyShops(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const getMemoryShops = () => {
    const userShops: any[] = [];
    for (const shop of memoryDb.shops.values()) {
      if (shop.ownerId === req.user!.userId || shop.ownerMobile === req.user!.mobileNumber) {
        userShops.push({ ...shop, ownerName: req.user!.name, ownerMobile: req.user!.mobileNumber, role: 'OWNER' });
      }
    }
    for (const perm of memoryDb.staffPermissions.values()) {
      if (perm.userId === req.user!.userId) {
        const shop = memoryDb.shops.get(perm.shopId);
        if (shop && !userShops.some(s => s.id === shop.id)) {
          const ownerUser = memoryDb.users.get(shop.ownerId);
          userShops.push({
            ...shop,
            ownerName: ownerUser?.name || '',
            ownerMobile: ownerUser?.mobileNumber || '',
            role: perm.role || 'STAFF',
            permissions: perm.permissions
          });
        }
      }
    }
    return res.json({ shops: userShops });
  };

  if (useMemoryDb) {
    return getMemoryShops();
  }

  try {
    const resShops = await pool.query(
      `SELECT s.*, u.name as owner_name, u.mobile_number as owner_mobile, 'OWNER' as role, '["ALL"]'::jsonb as permissions
       FROM shops s
       JOIN users u ON s.owner_id = u.id
       WHERE s.owner_id = $1
       UNION
       SELECT s.*, u.name as owner_name, u.mobile_number as owner_mobile, sp.role, sp.permissions
       FROM shops s
       JOIN users u ON s.owner_id = u.id
       JOIN staff_permissions sp ON s.id = sp.shop_id
       WHERE sp.user_id = $1`,
      [req.user.userId]
    );
    return res.json({ shops: resShops.rows.map(mapShopRow) });
  } catch (err) {
    console.warn('Database error in getMyShops, falling back to memory store:', err);
    setUseMemoryDb(true);
    return getMemoryShops();
  }
}

export async function getShopById(req: AuthenticatedRequest, res: Response) {
  const shopId = req.params.shopId;
  if (!shopId) {
    return res.status(400).json({ error: 'Missing shopId' });
  }

  if (useMemoryDb) {
    const shop = memoryDb.shops.get(shopId);
    if (!shop) {
      return res.status(404).json({ error: 'Shop not found' });
    }
    const ownerUser = memoryDb.users.get(shop.ownerId);
    return res.json({
      shop: {
        ...shop,
        ownerName: ownerUser?.name || '',
        ownerMobile: ownerUser?.mobileNumber || ''
      }
    });
  }

  try {
    const resShop = await pool.query(
      `SELECT s.*, u.name as owner_name, u.mobile_number as owner_mobile
       FROM shops s
       LEFT JOIN users u ON s.owner_id = u.id
       WHERE s.id = $1`,
      [shopId]
    );
    if (resShop.rows.length === 0) {
      return res.status(404).json({ error: 'Shop not found' });
    }
    return res.json({ shop: mapShopRow(resShop.rows[0]) });
  } catch (err) {
    return res.status(500).json({ error: 'Database error fetching shop' });
  }
}
