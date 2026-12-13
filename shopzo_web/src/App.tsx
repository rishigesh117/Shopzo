import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import { Sidebar } from './components/Sidebar';
import { MobileNav } from './components/MobileNav';
import { Header } from './components/Header';
import { ToastContainer } from './components/ToastContainer';
import { ProductModal } from './components/ProductModal';
import { CustomerModal } from './components/CustomerModal';
import { PaymentModal } from './components/PaymentModal';
import { CreateShopModal } from './components/CreateShopModal';
import { ReceiptModal } from './components/ReceiptModal';

import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { BillingPage } from './pages/BillingPage';
import { ProductsPage } from './pages/ProductsPage';
import { CustomersPage } from './pages/CustomersPage';
import { BillsPage } from './pages/BillsPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { StaffPage } from './pages/StaffPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { PlatformAdminPage } from './pages/PlatformAdminPage';

import { 
  FileText, 
  Truck,
  Wallet,
  UserCheck, 
  BarChart3, 
  Settings, 
  ShieldCheck,
  LogOut, 
  X, 
  Store, 
  PlusCircle 
} from 'lucide-react';
import { Bill, Product, Customer } from './types';
import { canAccessTab } from './utils/permissions';

const VALID_TABS = ['dashboard', 'billing', 'products', 'customers', 'bills', 'purchases', 'expenses', 'staff', 'reports', 'settings', 'platform-admin'];

const getInitialTab = (): string => {
  if (typeof window !== 'undefined') {
    const hash = window.location.hash.replace('#', '').trim();
    if (hash && VALID_TABS.includes(hash)) return hash;
    const saved = sessionStorage.getItem('shopzo_active_tab');
    if (saved && VALID_TABS.includes(saved)) return saved;
  }
  return 'dashboard';
};

const MainLayout: React.FC = () => {
  const { isAuthenticated, currentShop, shops, logout, user, isLoading, isOwner, hasPermission } = useAuth();
  const { categories, bills, createProduct, updateProduct, createCustomer, recordCustomerPayment, recordBillPayment } = useApp();

  const [currentTab, setCurrentTab] = useState<string>(getInitialTab);
  const [isMobileMoreOpen, setIsMobileMoreOpen] = useState<boolean>(false);
  const [isCreateShopOpen, setIsCreateShopOpen] = useState<boolean>(false);
  const [isAddProductOpen, setIsAddProductOpen] = useState<boolean>(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isAddCustomerOpen, setIsAddCustomerOpen] = useState<boolean>(false);
  const [payingCustomer, setPayingCustomer] = useState<Customer | null>(null);
  const [payingBill, setPayingBill] = useState<Bill | null>(null);
  const [viewingBill, setViewingBill] = useState<Bill | null>(null);

  // Sync tab with URL hash and sessionStorage (guarded by permissions)
  const handleSelectTab = (tab: string) => {
    const targetTab = canAccessTab(currentShop, tab, user?.mobileNumber) ? tab : 'dashboard';
    setCurrentTab(targetTab);
    sessionStorage.setItem('shopzo_active_tab', targetTab);
    if (window.location.hash !== `#${targetTab}`) {
      window.location.hash = targetTab;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Redirect away from any unauthorized tab (e.g. stale hash or permission change)
  React.useEffect(() => {
    if (currentShop && !canAccessTab(currentShop, currentTab, user?.mobileNumber)) {
      setCurrentTab('dashboard');
      sessionStorage.setItem('shopzo_active_tab', 'dashboard');
      if (window.location.hash !== '#dashboard') {
        window.location.hash = 'dashboard';
      }
    }
  }, [currentShop, currentTab, user?.mobileNumber]);

  // Listen to browser navigation (back/forward or direct hash entry)
  React.useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash.replace('#', '').trim();
      if (hash && VALID_TABS.includes(hash)) {
        const targetTab = canAccessTab(currentShop, hash, user?.mobileNumber) ? hash : 'dashboard';
        setCurrentTab(targetTab);
        sessionStorage.setItem('shopzo_active_tab', targetTab);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [currentShop, user?.mobileNumber]);

  // Show clean loading state while validating saved session
  if (isLoading && !user) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-color)', color: 'var(--text-primary)' }}>
        <div style={{ width: '44px', height: '44px', border: '3px solid rgba(99, 102, 241, 0.2)', borderTopColor: 'var(--primary)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <p style={{ marginTop: '16px', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.95rem' }}>Loading Shopzo...</p>
      </div>
    );
  }

  // If user is not authenticated, render login/signup flow
  if (!isAuthenticated) {
    return <AuthPage />;
  }

  // If user has no registered shop yet, render quick setup screen
  if (!currentShop && shops.length === 0) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', background: 'var(--bg-color)' }}>
        <div className="card" style={{ maxWidth: '480px', width: '100%', padding: '36px', textAlign: 'center' }}>
          <div style={{ width: '64px', height: '64px', borderRadius: '18px', background: 'rgba(99, 102, 241, 0.12)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
            <Store size={32} />
          </div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '8px' }}>Welcome to Shopzo</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '24px' }}>
            Hello, <strong>{user?.name || 'Store Owner'}</strong>! To start billing and managing products, create your first shop profile—or sign out if you are a staff member switching accounts.
          </p>
          <button 
            onClick={() => setIsCreateShopOpen(true)}
            className="btn btn-primary btn-lg" 
            style={{ width: '100%', justifyContent: 'center' }}
          >
            <PlusCircle size={20} /> Register New Shop
          </button>
          <button
            onClick={logout}
            className="btn btn-outline"
            style={{ width: '100%', justifyContent: 'center', marginTop: '12px', color: 'var(--danger)', borderColor: 'rgba(239, 68, 68, 0.3)' }}
          >
            <LogOut size={16} /> Sign Out / Switch Account
          </button>
          {isCreateShopOpen && <CreateShopModal onClose={() => setIsCreateShopOpen(false)} />}
        </div>
      </div>
    );
  }

  const getPageTitle = (tab: string) => {
    switch (tab) {
      case 'dashboard': return 'Dashboard Overview';
      case 'billing': return 'Point of Sale Terminal';
      case 'products': return 'Product Catalog & Inventory';
      case 'customers': return 'Khata & Customer Accounts';
      case 'bills': return 'Past Invoices & Receipts';
      case 'purchases': return 'Suppliers & Purchase Bills';
      case 'expenses': return 'Expenses & Cash Day Book';
      case 'staff': return 'Staff & Access Management';
      case 'reports': return 'Financial Analytics & Reports';
      case 'settings': return isOwner ? 'Store & Account Settings' : 'Account & Store Info';
      case 'platform-admin': return 'Platform Admin — Website Logins';
      default: return 'Shopzo';
    }
  };

  return (
    <div className="app-layout">
      {/* Desktop Sidebar */}
      <Sidebar 
        currentTab={currentTab} 
        onSelectTab={handleSelectTab}
        onOpenCreateShop={() => setIsCreateShopOpen(true)}
      />

      {/* Main Content Area */}
      <div className="main-content">
        <Header title={getPageTitle(currentTab)} />

        <main style={{ paddingBottom: '80px' }}>
          {currentTab === 'dashboard' && (
            <DashboardPage
              onNavigate={handleSelectTab}
              onOpenAddProduct={() => {
                setEditingProduct(null);
                setIsAddProductOpen(true);
              }}
              onOpenAddCustomer={() => setIsAddCustomerOpen(true)}
              onViewBill={(bill) => setViewingBill(bill)}
            />
          )}

          {currentTab === 'billing' && canAccessTab(currentShop, 'billing') && (
            <BillingPage 
              onOpenAddCustomer={() => setIsAddCustomerOpen(true)}
              onBillGenerated={(bill) => setViewingBill(bill)}
            />
          )}

          {currentTab === 'products' && canAccessTab(currentShop, 'products') && (
            <ProductsPage 
              onOpenAddProduct={() => {
                setEditingProduct(null);
                setIsAddProductOpen(true);
              }}
              onEditProduct={(p) => {
                setEditingProduct(p);
                setIsAddProductOpen(true);
              }}
            />
          )}

          {currentTab === 'customers' && canAccessTab(currentShop, 'customers') && (
            <CustomersPage 
              onOpenAddCustomer={() => setIsAddCustomerOpen(true)}
              onRecordPayment={(customer) => setPayingCustomer(customer)}
            />
          )}

          {currentTab === 'bills' && canAccessTab(currentShop, 'bills') && <BillsPage />}
          {currentTab === 'purchases' && canAccessTab(currentShop, 'purchases') && <PurchasesPage />}
          {currentTab === 'expenses' && canAccessTab(currentShop, 'expenses') && <ExpensesPage />}
          {currentTab === 'staff' && canAccessTab(currentShop, 'staff') && <StaffPage />}
          {currentTab === 'reports' && canAccessTab(currentShop, 'reports') && <ReportsPage />}
          {currentTab === 'settings' && <SettingsPage />}
          {currentTab === 'platform-admin' && canAccessTab(currentShop, 'platform-admin', user?.mobileNumber) && (
            <PlatformAdminPage />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <MobileNav 
        currentTab={currentTab} 
        onSelectTab={handleSelectTab}
        onOpenMore={() => setIsMobileMoreOpen(true)}
      />

      {/* Mobile More Drawer Modal */}
      {isMobileMoreOpen && (
        <div className="modal-overlay" onClick={() => setIsMobileMoreOpen(false)} style={{ alignItems: 'flex-end', padding: 0 }}>
          <div 
            className="modal-content" 
            onClick={(e) => e.stopPropagation()} 
            style={{ 
              maxWidth: '100%', 
              width: '100%', 
              borderBottomLeftRadius: 0, 
              borderBottomRightRadius: 0,
              padding: '20px 20px 36px',
              animation: 'slideUp 0.25s ease'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <div style={{ fontSize: '1.1rem', fontWeight: 800 }}>Store Navigation</div>
              <button onClick={() => setIsMobileMoreOpen(false)} className="btn btn-outline btn-sm btn-icon">
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px', marginBottom: '20px' }}>
              {canAccessTab(currentShop, 'bills') && (
                <button 
                  onClick={() => { handleSelectTab('bills'); setIsMobileMoreOpen(false); }}
                  className="btn btn-outline"
                  style={{ height: '54px', justifyContent: 'flex-start', gap: '10px' }}
                >
                  <FileText size={18} style={{ color: 'var(--primary)' }} /> Past Invoices
                </button>
              )}

              {canAccessTab(currentShop, 'staff') && (
                <button 
                  onClick={() => { handleSelectTab('staff'); setIsMobileMoreOpen(false); }}
                  className="btn btn-outline"
                  style={{ height: '54px', justifyContent: 'flex-start', gap: '10px' }}
                >
                  <UserCheck size={18} style={{ color: '#06b6d4' }} /> Staff Team
                </button>
              )}

              {canAccessTab(currentShop, 'reports') && (
                <button 
                  onClick={() => { handleSelectTab('reports'); setIsMobileMoreOpen(false); }}
                  className="btn btn-outline"
                  style={{ height: '54px', justifyContent: 'flex-start', gap: '10px' }}
                >
                  <BarChart3 size={18} style={{ color: '#10b981' }} /> Reports
                </button>
              )}

              {canAccessTab(currentShop, 'purchases') && (
                <button 
                  onClick={() => { handleSelectTab('purchases'); setIsMobileMoreOpen(false); }}
                  className="btn btn-outline"
                  style={{ height: '54px', justifyContent: 'flex-start', gap: '10px' }}
                >
                  <Truck size={18} style={{ color: 'var(--primary)' }} /> Purchases
                </button>
              )}

              {canAccessTab(currentShop, 'expenses') && (
                <button 
                  onClick={() => { handleSelectTab('expenses'); setIsMobileMoreOpen(false); }}
                  className="btn btn-outline"
                  style={{ height: '54px', justifyContent: 'flex-start', gap: '10px' }}
                >
                  <Wallet size={18} style={{ color: 'var(--warning)' }} /> Expenses & Day Book
                </button>
              )}

              <button 
                onClick={() => { handleSelectTab('settings'); setIsMobileMoreOpen(false); }}
                className="btn btn-outline"
                style={{ height: '54px', justifyContent: 'flex-start', gap: '10px' }}
              >
                <Settings size={18} style={{ color: '#f59e0b' }} /> {isOwner ? 'Settings' : 'Account'}
              </button>

              {canAccessTab(currentShop, 'platform-admin', user?.mobileNumber) && (
                <button
                  onClick={() => { handleSelectTab('platform-admin'); setIsMobileMoreOpen(false); }}
                  className="btn btn-outline"
                  style={{ height: '54px', justifyContent: 'flex-start', gap: '10px' }}
                >
                  <ShieldCheck size={18} style={{ color: 'var(--primary)' }} /> Platform Admin
                </button>
              )}
            </div>

            <button 
              onClick={() => { logout(); setIsMobileMoreOpen(false); }}
              className="btn btn-outline"
              style={{ width: '100%', color: 'var(--danger)', borderColor: 'rgba(239, 68, 68, 0.3)', justifyContent: 'center' }}
            >
              <LogOut size={16} /> Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Global Modals */}
      {isCreateShopOpen && isOwner && <CreateShopModal onClose={() => setIsCreateShopOpen(false)} />}
      
      {isAddProductOpen && (editingProduct ? hasPermission('INVENTORY_EDIT') : hasPermission('INVENTORY_ADD')) && (
        <ProductModal 
          product={editingProduct}
          categories={categories}
          onSave={async (data) => {
            if (editingProduct) {
              await updateProduct(editingProduct.id, data);
            } else {
              await createProduct(data);
            }
            setIsAddProductOpen(false);
            setEditingProduct(null);
          }}
          onClose={() => {
            setIsAddProductOpen(false);
            setEditingProduct(null);
          }}
        />
      )}

      {isAddCustomerOpen && hasPermission('CUSTOMERS_MANAGE') && (
        <CustomerModal 
          onSave={async (name, mobile, address) => {
            await createCustomer(name, mobile, address);
            setIsAddCustomerOpen(false);
          }}
          onClose={() => setIsAddCustomerOpen(false)}
        />
      )}

      {payingCustomer && hasPermission(['PAYMENTS_RECORD', 'CUSTOMERS_MANAGE']) && (
        <PaymentModal 
          customer={payingCustomer}
          onSave={async (amountPaise, method) => {
            await recordCustomerPayment(payingCustomer.id, amountPaise, method);
            setPayingCustomer(null);
          }}
          onClose={() => setPayingCustomer(null)}
        />
      )}

      {payingBill && hasPermission(['PAYMENTS_RECORD', 'CUSTOMERS_MANAGE', 'BILLING_CREATE']) && (
        <PaymentModal
          bill={payingBill}
          onSave={async (amountPaise, method) => {
            await recordBillPayment(payingBill.id, amountPaise, method);
            setPayingBill(null);
          }}
          onClose={() => setPayingBill(null)}
        />
      )}

      {viewingBill && (
        <ReceiptModal 
          bill={bills.find((b) => b.id === viewingBill.id) || viewingBill}
          onCollectPayment={
            hasPermission(['PAYMENTS_RECORD', 'CUSTOMERS_MANAGE', 'BILLING_CREATE'])
              ? (b) => {
                  setViewingBill(null);
                  setPayingBill(b);
                }
              : undefined
          }
          onClose={() => setViewingBill(null)}
        />
      )}

      {/* Floating System Notifications */}
      <ToastContainer />
    </div>
  );
};

export function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <MainLayout />
      </AppProvider>
    </AuthProvider>
  );
}

export default App;
