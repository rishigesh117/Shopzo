import React, { useEffect, useState, useCallback } from 'react';
import { 
  User, 
  Store, 
  Database, 
  RefreshCw, 
  CheckCircle2, 
  LogOut, 
  Shield, 
  Phone, 
  MapPin, 
  PlusCircle, 
  Check, 
  Laptop,
  Download,
  Upload,
  Users,
  Activity,
  Lock
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { api } from '../api/client';
import { CreateShopModal } from '../components/CreateShopModal';
import { formatDate } from '../utils/format';
import { PERMISSION_LABEL_MAP, canAccessTab } from '../utils/permissions';
import type { PlatformLoginStats } from '../types';

export const SettingsPage: React.FC = () => {
  const { user, currentShop, shops, switchShop, logout, isOwner } = useAuth();
  const { syncData, isSyncing, lastSyncedAt, products, customers, bills, showToast } = useApp();
  const [isCreateShopOpen, setIsCreateShopOpen] = useState(false);
  const staffPermissions = currentShop?.permissions || [];

  const isDefaultPlatformAdmin = user?.mobileNumber === '8870635581';
  const [platformStats, setPlatformStats] = useState<PlatformLoginStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [adminKeyInput, setAdminKeyInput] = useState('');
  const [showAdminUnlock, setShowAdminUnlock] = useState(false);

  const loadPlatformStats = useCallback(async (keyOverride?: string) => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      const res = await api.getPlatformLoginStats(keyOverride);
      setPlatformStats(res);
      setShowAdminUnlock(false);
    } catch (err: any) {
      setStatsError(err?.message || 'Unable to load website login stats');
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isDefaultPlatformAdmin) {
      loadPlatformStats();
    }
  }, [isDefaultPlatformAdmin, loadPlatformStats]);

  const handleManualSync = async () => {
    try {
      await syncData();
      showToast('Cloud database synchronized successfully', 'success');
    } catch (err: any) {
      showToast('Sync failed: ' + (err.message || 'Network error'), 'error');
    }
  };

  const handleClearCache = () => {
    if (confirm('Do you want to refresh cached data from the cloud server? This will keep all your database records intact.')) {
      window.location.reload();
    }
  };

  const handleExportBackup = () => {
    if (!currentShop) return;
    const backupData = {
      version: 1,
      exportedAt: Date.now(),
      shopId: currentShop.id,
      shopName: currentShop.name,
      shopCode: currentShop.shopCode,
      products,
      customers,
      bills,
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Shopzo_Backup_${currentShop.shopCode}_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup exported successfully', 'success');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentShop) return;
    try {
      const text = await file.text();
      const backup = JSON.parse(text);
      if (!backup.products && !backup.customers && !backup.bills) {
        throw new Error('Invalid backup file format');
      }
      const operations: any[] = [];
      const now = Date.now();
      (backup.products || []).forEach((p: any) => {
        operations.push({
          id: p.id || Math.random().toString(),
          entityType: 'PRODUCT',
          entityId: p.id,
          operationType: 'CREATE',
          payload: p,
          shopId: currentShop.id,
          createdAt: now,
        });
      });
      (backup.customers || []).forEach((c: any) => {
        operations.push({
          id: c.id || Math.random().toString(),
          entityType: 'CUSTOMER',
          entityId: c.id,
          operationType: 'CREATE',
          payload: c,
          shopId: currentShop.id,
          createdAt: now,
        });
      });
      (backup.bills || []).forEach((b: any) => {
        operations.push({
          id: b.id || Math.random().toString(),
          entityType: 'BILL',
          entityId: b.id,
          operationType: 'CREATE',
          payload: b,
          shopId: currentShop.id,
          createdAt: now,
        });
      });
      if (operations.length > 0) {
        await api.pushSync(currentShop.id, operations);
        await syncData();
        showToast(`Successfully restored ${backup.products?.length || 0} products & ${backup.bills?.length || 0} bills!`, 'success');
      }
    } catch (err: any) {
      showToast('Restore failed: ' + (err.message || 'Invalid file'), 'error');
    }
  };

  return (
    <div className="page-container">
      {/* Top Header */}
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
          {isOwner ? 'System & Store Settings' : 'Staff Account & Store Info'}
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '4px' }}>
          {isOwner
            ? 'Manage your owner account, multi-store instances, and cloud database synchronization'
            : 'View your assigned store, granted permissions, and cloud sync status'}
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '24px' }}>
        {/* Account Profile Card */}
        <div className="card" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '18px' }}>
            <User size={20} style={{ color: 'var(--primary)' }} />
            <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>
              {isOwner ? 'Owner Account Information' : 'Staff Account Information'}
            </h2>
          </div>

          <div 
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '16px', 
              padding: '16px', 
              borderRadius: '12px', 
              background: 'rgba(99, 102, 241, 0.08)',
              border: '1px solid rgba(99, 102, 241, 0.2)',
              marginBottom: '20px'
            }}
          >
            <div 
              style={{ 
                width: '56px', 
                height: '56px', 
                borderRadius: '16px', 
                background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', 
                color: '#ffffff',
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                fontSize: '1.5rem',
                fontWeight: 800,
                boxShadow: '0 4px 12px rgba(99, 102, 241, 0.3)'
              }}
            >
              {user?.name ? user.name.charAt(0).toUpperCase() : (isOwner ? 'O' : 'S')}
            </div>
            <div>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                {user?.name || (isOwner ? 'Shop Owner' : 'Staff Member')}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                <Phone size={13} /> {user?.mobileNumber || 'Not available'}
              </div>
              <span className="badge badge-primary" style={{ marginTop: '6px', display: 'inline-flex', fontSize: '0.72rem' }}>
                <Shield size={11} style={{ marginRight: '4px' }} /> {isOwner ? 'Verified Business Account' : `Staff @ ${currentShop?.name || 'Assigned Store'}`}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '0.9rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--surface-border)' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Account User ID</span>
              <span style={{ fontWeight: 600, fontFamily: 'monospace', fontSize: '0.8rem' }}>{user?.id || '—'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--surface-border)' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Member Since</span>
              <span style={{ fontWeight: 600 }}>{user?.createdAt ? formatDate(user.createdAt) : '2026'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Account Type</span>
              <span style={{ fontWeight: 700, color: 'var(--primary)' }}>
                {isOwner ? 'Multi-Store Merchant' : 'Staff Member'}
              </span>
            </div>
          </div>

          {!isOwner && (
            <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid var(--surface-border)' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '8px' }}>
                Your Assigned Permissions
              </div>
              {staffPermissions.length > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {staffPermissions.map((perm) => (
                    <span key={perm} className="badge badge-neutral" style={{ fontSize: '0.72rem', padding: '3px 8px' }}>
                      {PERMISSION_LABEL_MAP[perm] || perm}
                    </span>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                  No permissions assigned yet. Contact your store owner.
                </div>
              )}
            </div>
          )}

          <div style={{ marginTop: '20px' }}>
            <button 
              onClick={logout} 
              className="btn btn-outline" 
              style={{ width: '100%', color: 'var(--danger)', borderColor: 'rgba(239, 68, 68, 0.3)' }}
            >
              <LogOut size={16} /> Sign Out of All Sessions
            </button>
          </div>
        </div>

        {/* Current Active Store Card */}
        <div className="card" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Store size={20} style={{ color: 'var(--primary)' }} />
              <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                {isOwner ? 'Store Profile' : 'Assigned Store'}
              </h2>
            </div>
            {isOwner && (
              <button onClick={() => setIsCreateShopOpen(true)} className="btn btn-primary btn-sm">
                <PlusCircle size={14} /> New Store
              </button>
            )}
          </div>

          <div style={{ padding: '16px', borderRadius: '12px', background: 'var(--surface-color)', border: '1px solid var(--surface-border)', marginBottom: '18px' }}>
            <div style={{ fontSize: '1.2rem', fontWeight: 800 }}>{currentShop?.name || 'Main Branch'}</div>
            {currentShop?.address && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                <MapPin size={13} /> {currentShop.address}
              </div>
            )}
            {!isOwner && currentShop?.ownerName && (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '6px' }}>
                Store Owner: <strong>{currentShop.ownerName}</strong>{currentShop.ownerMobile ? ` (${currentShop.ownerMobile})` : ''}
              </div>
            )}
            <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>PAIRING CODE:</span>
              <span style={{ fontFamily: 'monospace', fontWeight: 800, background: 'rgba(99, 102, 241, 0.1)', color: 'var(--primary)', padding: '2px 8px', borderRadius: '4px', letterSpacing: '1px' }}>
                {currentShop?.shopCode || 'N/A'}
              </span>
            </div>
          </div>

          {/* All Owned / Assigned Shops List */}
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '10px' }}>
              {isOwner ? `Your Stores (${shops.length})` : `Assigned Stores (${shops.length})`}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {shops.map(s => {
                const isSelected = s.id === currentShop?.id;
                return (
                  <div
                    key={s.id}
                    onClick={() => switchShop(s.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: '8px',
                      border: `1px solid ${isSelected ? 'var(--primary)' : 'var(--surface-border)'}`,
                      background: isSelected ? 'rgba(99, 102, 241, 0.08)' : 'transparent',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: isSelected ? 'var(--primary)' : 'var(--text-primary)' }}>
                        {s.name}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        Code: {s.shopCode}
                      </div>
                    </div>
                    {isSelected && <Check size={18} style={{ color: 'var(--primary)' }} />}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Database & Cloud Synchronization */}
        <div className="card" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '18px' }}>
            <Database size={20} style={{ color: 'var(--primary)' }} />
            <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Unified Database & Cloud Sync</h2>
          </div>

          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '18px', lineHeight: 1.5 }}>
            The Web Application and the Android Mobile Application share the exact same PostgreSQL database on Vercel. 
            All sales, products, and Khata dues are preserved across Chrome, Android, and tablets in real-time.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.88rem', marginBottom: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--surface-color)', borderRadius: '8px' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Cloud Backend</span>
              <span style={{ fontWeight: 600, color: 'var(--primary)', fontFamily: 'monospace' }}>{api.getBaseUrl()}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--surface-color)', borderRadius: '8px' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Connection Status</span>
              <span style={{ fontWeight: 700, color: 'var(--success)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CheckCircle2 size={15} /> Online & Synchronized
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--surface-color)', borderRadius: '8px' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Last Synced</span>
              <span style={{ fontWeight: 600 }}>{lastSyncedAt ? formatDate(lastSyncedAt) : 'Just now'}</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px' }}>
            <button 
              onClick={handleManualSync} 
              disabled={isSyncing} 
              className="btn btn-primary"
              style={{ flex: 1 }}
            >
              <RefreshCw size={15} className={isSyncing ? 'spin' : ''} />
              {isSyncing ? 'Syncing...' : 'Sync Cloud Now'}
            </button>
            <button 
              onClick={handleClearCache} 
              className="btn btn-outline"
            >
              Reload
            </button>
          </div>
        </div>

        {/* Database Backup & Restore (Owner only) */}
        {isOwner && (
          <div className="card" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '18px' }}>
              <Database size={20} style={{ color: '#0d9488' }} />
              <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Database Backup & Restore</h2>
            </div>

            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '18px', lineHeight: 1.5 }}>
              Export a safe versioned backup of products, sales, customers, and financial records or restore data from your mobile app.
            </p>

            <div style={{ display: 'flex', gap: '12px', marginTop: 'auto' }}>
              <button
                onClick={handleExportBackup}
                className="btn btn-outline"
                style={{ flex: 1, gap: '6px' }}
              >
                <Download size={15} /> Export
              </button>
              <label
                className="btn"
                style={{
                  flex: 1,
                  gap: '6px',
                  background: '#eab308',
                  color: '#000000',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Upload size={15} /> Restore
                <input
                  type="file"
                  accept=".json"
                  style={{ display: 'none' }}
                  onChange={handleImportBackup}
                />
              </label>
            </div>
          </div>
        )}

        {/* Device Compatibility & Web App Details */}
        <div className="card" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '18px' }}>
            <Laptop size={20} style={{ color: 'var(--primary)' }} />
            <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Google Chrome & Cross-Device Support</h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '0.88rem' }}>
            <div style={{ padding: '14px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.2)' }}>
              <div style={{ fontWeight: 700, color: 'var(--success)', marginBottom: '4px' }}>
                ✓ Optimized for Chrome on Laptops & Mobiles
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                This web application adapts automatically to desktop keyboard/mouse POS workflows, laptop screens, and mobile Chrome touch screens with smooth navigation.
              </p>
            </div>

            <div style={{ padding: '14px', borderRadius: '10px', background: 'var(--surface-color)', border: '1px solid var(--surface-border)' }}>
              <div style={{ fontWeight: 700, marginBottom: '4px' }}>
                Thermal Printer & Standard A4 Support
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                Print bills directly to 58mm/80mm thermal receipt printers or regular desktop A4/letter office printers via Chrome's native print dialogue.
              </p>
            </div>

            <div style={{ padding: '14px', borderRadius: '10px', background: 'var(--surface-color)', border: '1px solid var(--surface-border)' }}>
              <div style={{ fontWeight: 700, marginBottom: '4px' }}>
                Live Catalog Synced
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                Connected to <strong>{currentShop?.name || 'Store'}</strong>
                {canAccessTab(currentShop, 'products') ? ` • ${products.length} products` : ''}
                {canAccessTab(currentShop, 'customers') ? ` • ${customers.length} customers` : ''}
                {canAccessTab(currentShop, 'bills') ? ` • ${bills.length} invoices` : ''}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Platform Website Logins & Registered Users Analytics (Visible to Platform Owner / Admin Key) */}
      {(isDefaultPlatformAdmin || platformStats || isOwner) && (
        <div className="card" style={{ padding: '24px', marginTop: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Users size={20} style={{ color: 'var(--primary)' }} />
              <div>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Website Users & Login Tracker</h2>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  See how many shop owners & staff registered and logged in to your Shopzo website.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              {platformStats && (
                <span className={`badge ${platformStats.storageMode === 'POSTGRESQL' ? 'badge-success' : 'badge-warning'}`}>
                  {platformStats.storageMode === 'POSTGRESQL' ? 'PostgreSQL Persistent' : 'In-Memory Fallback'}
                </span>
              )}
              {(isDefaultPlatformAdmin || platformStats) ? (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={statsLoading}
                  onClick={() => loadPlatformStats(adminKeyInput || undefined)}
                >
                  <RefreshCw size={14} className={statsLoading ? 'spin-icon' : ''} /> {statsLoading ? 'Loading...' : 'Refresh'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setShowAdminUnlock((prev) => !prev)}
                >
                  <Lock size={14} /> Platform Admin Access
                </button>
              )}
            </div>
          </div>

          {!isDefaultPlatformAdmin && !platformStats && showAdminUnlock && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadPlatformStats(adminKeyInput);
              }}
              style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', padding: '14px', borderRadius: '10px', background: 'var(--surface-raised)', marginBottom: '14px' }}
            >
              <input
                type="password"
                className="form-input"
                placeholder="Enter ADMIN_SECRET or sign in with 8870635581"
                value={adminKeyInput}
                onChange={(e) => setAdminKeyInput(e.target.value)}
                style={{ flex: 1, minWidth: '240px' }}
              />
              <button type="submit" className="btn btn-primary btn-sm" disabled={statsLoading}>
                Unlock Analytics
              </button>
            </form>
          )}

          {statsError && (
            <div style={{ padding: '10px 14px', borderRadius: '8px', background: 'var(--danger-light)', color: 'var(--danger-dark)', fontSize: '0.84rem', marginBottom: '14px' }}>
              {statsError}
            </div>
          )}

          {platformStats && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {platformStats.storageMode !== 'POSTGRESQL' && (
                <div style={{ padding: '12px 14px', borderRadius: '10px', background: 'var(--warning-light)', color: 'var(--warning-dark)', fontSize: '0.84rem' }}>
                  <strong>Note:</strong> PostgreSQL is currently unreachable, so login counts are running in temporary memory fallback. Set a live <code>DATABASE_URL</code> in Vercel so login analytics persist permanently across restarts.
                </div>
              )}

              {/* Summary KPIs */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
                <div style={{ padding: '14px 16px', borderRadius: '10px', background: 'var(--surface-raised)' }}>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 600 }}>Total Registered Users</div>
                  <div style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                    {platformStats.summary.totalUsers}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {platformStats.summary.totalOwners} owners &bull; {platformStats.summary.totalStaff} staff
                  </div>
                </div>

                <div style={{ padding: '14px 16px', borderRadius: '10px', background: 'var(--surface-raised)' }}>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 600 }}>Total Registered Shops</div>
                  <div style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--primary)', marginTop: '4px' }}>
                    {platformStats.summary.totalShops}
                  </div>
                </div>

                <div style={{ padding: '14px 16px', borderRadius: '10px', background: 'var(--surface-raised)' }}>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 600 }}>Logged In Today</div>
                  <div style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--success)', marginTop: '4px' }}>
                    {platformStats.summary.activeTodayUsers}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {platformStats.summary.loginsToday} sign-ins today
                  </div>
                </div>

                <div style={{ padding: '14px 16px', borderRadius: '10px', background: 'var(--surface-raised)' }}>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 600 }}>All-Time Website Logins</div>
                  <div style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                    {platformStats.summary.totalLogins}
                  </div>
                </div>
              </div>

              {/* Registered Accounts Table */}
              <div>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Activity size={16} color="var(--primary)" /> Registered Accounts ({platformStats.users.length})
                </h3>
                <div className="table-wrapper">
                  <table>
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Mobile</th>
                        <th>Role</th>
                        <th>Shops</th>
                        <th style={{ textAlign: 'right' }}>Logins</th>
                        <th>Last Login</th>
                        <th>Joined</th>
                      </tr>
                    </thead>
                    <tbody>
                      {platformStats.users.map((u) => (
                        <tr key={u.id}>
                          <td style={{ fontWeight: 700 }}>{u.name}</td>
                          <td style={{ fontFamily: 'monospace' }}>{u.mobileNumber}</td>
                          <td>
                            <span className={`badge ${u.roles.includes('OWNER') ? 'badge-primary' : 'badge-success'}`}>
                              {u.roles.join(' / ')}
                            </span>
                          </td>
                          <td style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                            {u.shopNames.length > 0 ? u.shopNames.join(', ') : 'No shop yet'}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>{u.loginCount}</td>
                          <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            {u.lastLoginAt ? formatDate(u.lastLoginAt) : 'Not recorded yet'}
                          </td>
                          <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            {formatDate(u.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Recent Login Events Table */}
              {platformStats.recentLogins.length > 0 && (
                <div>
                  <h3 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '10px' }}>
                    Recent Login Events ({platformStats.recentLogins.length})
                  </h3>
                  <div className="table-wrapper">
                    <table>
                      <thead>
                        <tr>
                          <th>Time</th>
                          <th>User</th>
                          <th>Mobile</th>
                          <th>Role</th>
                          <th>Source</th>
                          <th style={{ textAlign: 'right' }}>Shops</th>
                        </tr>
                      </thead>
                      <tbody>
                        {platformStats.recentLogins.map((ev) => (
                          <tr key={ev.id}>
                            <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{formatDate(ev.createdAt)}</td>
                            <td style={{ fontWeight: 600 }}>{ev.name}</td>
                            <td style={{ fontFamily: 'monospace' }}>{ev.mobileNumber}</td>
                            <td><span className="badge badge-primary">{ev.roleSummary}</span></td>
                            <td><span className="badge badge-success">{ev.source}</span></td>
                            <td style={{ textAlign: 'right' }}>{ev.shopCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Modal to register new shop */}
      {isCreateShopOpen && isOwner && <CreateShopModal onClose={() => setIsCreateShopOpen(false)} />}
    </div>
  );
};
