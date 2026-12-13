import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, RefreshCw, Search, ShieldCheck, Users } from 'lucide-react';
import { api } from '../api/client';
import { formatDate } from '../utils/format';
import type { PlatformLoginStats } from '../types';

export const PlatformAdminPage: React.FC = () => {
  const [stats, setStats] = useState<PlatformLoginStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getPlatformLoginStats();
      setStats(data);
    } catch (err: any) {
      setError(err?.message || 'Unable to load website login stats');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const filteredUsers = useMemo(() => {
    if (!stats) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return stats.users;
    return stats.users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.mobileNumber.toLowerCase().includes(q) ||
        u.shopNames.some((s) => s.toLowerCase().includes(q))
    );
  }, [stats, searchQuery]);

  const filteredLogins = useMemo(() => {
    if (!stats) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return stats.recentLogins;
    return stats.recentLogins.filter(
      (ev) =>
        ev.name.toLowerCase().includes(q) ||
        ev.mobileNumber.toLowerCase().includes(q) ||
        ev.roleSummary.toLowerCase().includes(q)
    );
  }, [stats, searchQuery]);

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <ShieldCheck size={24} color="var(--primary)" /> Website Users & Login Tracker
          </h1>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            Private platform owner view — visible only to your Shopzo creator account.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {stats && (
            <span className={`badge ${stats.storageMode === 'POSTGRESQL' ? 'badge-success' : 'badge-warning'}`}>
              {stats.storageMode === 'POSTGRESQL' ? 'PostgreSQL Persistent' : 'In-Memory Fallback'}
            </span>
          )}
          <button type="button" className="btn btn-primary btn-sm" disabled={loading} onClick={loadStats}>
            <RefreshCw size={14} className={loading ? 'spin-icon' : ''} /> {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '12px 16px', borderRadius: 'var(--radius-md)', background: 'var(--danger-light)', color: 'var(--danger-dark)', fontSize: '0.88rem' }}>
          {error}
        </div>
      )}

      {stats && (
        <>
          {/* Summary KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
            <div className="card" style={{ padding: '18px 20px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>Total Registered Users</div>
              <div style={{ fontSize: '1.55rem', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                {stats.summary.totalUsers}
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                {stats.summary.totalOwners} owners &bull; {stats.summary.totalStaff} staff
              </div>
            </div>

            <div className="card" style={{ padding: '18px 20px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>Total Registered Shops</div>
              <div style={{ fontSize: '1.55rem', fontWeight: 800, color: 'var(--primary)', marginTop: '4px' }}>
                {stats.summary.totalShops}
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                Active merchant stores
              </div>
            </div>

            <div className="card" style={{ padding: '18px 20px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>Logged In Today</div>
              <div style={{ fontSize: '1.55rem', fontWeight: 800, color: 'var(--success)', marginTop: '4px' }}>
                {stats.summary.activeTodayUsers}
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                {stats.summary.loginsToday} sign-ins today
              </div>
            </div>

            <div className="card" style={{ padding: '18px 20px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>All-Time Website Logins</div>
              <div style={{ fontSize: '1.55rem', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                {stats.summary.totalLogins}
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                Across web & mobile
              </div>
            </div>
          </div>

          {/* Search Filter */}
          <div className="card" style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '380px' }}>
              <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="form-input"
                placeholder="Search by name, mobile, or shop..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ paddingLeft: '36px' }}
              />
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Showing {filteredUsers.length} account(s) &bull; {filteredLogins.length} recent login(s)
            </div>
          </div>

          {/* Registered Accounts Table */}
          <div>
            <h2 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Users size={17} color="var(--primary)" /> Registered Accounts ({filteredUsers.length})
            </h2>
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
                  {filteredUsers.map((u) => (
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
          <div>
            <h2 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Activity size={17} color="var(--success)" /> Recent Login Events ({filteredLogins.length})
            </h2>
            {filteredLogins.length === 0 ? (
              <div className="card" style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                No login events recorded yet.
              </div>
            ) : (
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
                    {filteredLogins.map((ev) => (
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
            )}
          </div>
        </>
      )}
    </div>
  );
};
