import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { User, Shop } from '../types';
import { api } from '../api/client';
import { isShopOwner, hasShopPermission } from '../utils/permissions';

interface AuthContextType {
  user: User | null;
  shops: Shop[];
  currentShop: Shop | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isOwner: boolean;
  hasPermission: (required: string | string[]) => boolean;
  login: (mobileNumber: string, password: string) => Promise<void>;
  register: (name: string, mobileNumber: string, password: string) => Promise<void>;
  resetPassword: (mobileNumber: string, newPassword: string) => Promise<void>;
  createShop: (name: string, address?: string) => Promise<Shop>;
  selectShop: (shop: Shop) => void;
  switchShop: (shopId: string) => void;
  refreshShops: () => Promise<void>;
  logout: () => void;
}

const SESSION_KEYS = ['shopzo_token', 'shopzo_shop_id', 'shopzo_user', 'shopzo_shops', 'shopzo_active_tab'] as const;

function clearTabSessionStorage() {
  SESSION_KEYS.forEach((key) => {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  });
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const saved = sessionStorage.getItem('shopzo_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [shops, setShops] = useState<Shop[]>(() => {
    try {
      const saved = sessionStorage.getItem('shopzo_shops');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [currentShop, setCurrentShop] = useState<Shop | null>(() => {
    try {
      const saved = sessionStorage.getItem('shopzo_shops');
      const list: Shop[] = saved ? JSON.parse(saved) : [];
      const savedId = sessionStorage.getItem('shopzo_shop_id');
      return list.find((s) => s.id === savedId) || list[0] || null;
    } catch {
      return null;
    }
  });

  const [token, setToken] = useState<string | null>(sessionStorage.getItem('shopzo_token'));
  const [isLoading, setIsLoading] = useState<boolean>(!user && !!token);

  // Initialize and validate session from this tab's token in background
  useEffect(() => {
    async function initSession() {
      const savedToken = sessionStorage.getItem('shopzo_token');
      if (!savedToken) {
        setIsLoading(false);
        return;
      }

      try {
        const { user } = await api.getMe();
        setUser(user);
        sessionStorage.setItem('shopzo_user', JSON.stringify(user));

        const { shops } = await api.getMyShops();
        setShops(shops);
        sessionStorage.setItem('shopzo_shops', JSON.stringify(shops));

        const savedShopId = sessionStorage.getItem('shopzo_shop_id');
        const matched = shops.find((s) => s.id === savedShopId) || shops[0] || null;
        if (matched) {
          setCurrentShop(matched);
          sessionStorage.setItem('shopzo_shop_id', matched.id);
        } else {
          setCurrentShop(null);
          sessionStorage.removeItem('shopzo_shop_id');
        }
      } catch (err) {
        console.warn('Session expired or invalid, clearing tab session.');
        clearTabSessionStorage();
        setToken(null);
        setUser(null);
        setCurrentShop(null);
        setShops([]);
      } finally {
        setIsLoading(false);
      }
    }

    initSession();
  }, []);

  const login = async (mobileNumber: string, password: string) => {
    setIsLoading(true);
    try {
      const res = await api.login(mobileNumber, password);
      sessionStorage.setItem('shopzo_token', res.token);
      sessionStorage.setItem('shopzo_user', JSON.stringify(res.user));
      sessionStorage.setItem('shopzo_shops', JSON.stringify(res.shops));
      setToken(res.token);
      setUser(res.user);
      setShops(res.shops);

      const targetShop = res.shops[0] || null;
      if (targetShop) {
        setCurrentShop(targetShop);
        sessionStorage.setItem('shopzo_shop_id', targetShop.id);
      } else {
        setCurrentShop(null);
        sessionStorage.removeItem('shopzo_shop_id');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (name: string, mobileNumber: string, password: string) => {
    setIsLoading(true);
    try {
      const res = await api.register(name, mobileNumber, password);
      sessionStorage.setItem('shopzo_token', res.token);
      sessionStorage.setItem('shopzo_user', JSON.stringify(res.user));
      sessionStorage.setItem('shopzo_shops', JSON.stringify([]));
      sessionStorage.removeItem('shopzo_shop_id');
      setToken(res.token);
      setUser(res.user);
      setShops([]);
      setCurrentShop(null);
    } finally {
      setIsLoading(false);
    }
  };

  const resetPassword = async (mobileNumber: string, newPassword: string) => {
    await api.resetPassword(mobileNumber, newPassword);
  };

  const createShop = async (name: string, address?: string): Promise<Shop> => {
    setIsLoading(true);
    try {
      const res = await api.createShop(name, address);
      const newShop = res.shop;
      const updatedShops = [...shops, newShop];
      setShops(updatedShops);
      sessionStorage.setItem('shopzo_shops', JSON.stringify(updatedShops));
      setCurrentShop(newShop);
      sessionStorage.setItem('shopzo_shop_id', newShop.id);
      return newShop;
    } finally {
      setIsLoading(false);
    }
  };

  const selectShop = (shop: Shop) => {
    setCurrentShop(shop);
    sessionStorage.setItem('shopzo_shop_id', shop.id);
  };

  const refreshShops = async () => {
    if (!token) return;
    try {
      const { shops } = await api.getMyShops();
      setShops(shops);
      sessionStorage.setItem('shopzo_shops', JSON.stringify(shops));
      if (currentShop) {
        const updated = shops.find((s) => s.id === currentShop.id) || shops[0] || null;
        setCurrentShop(updated);
        if (updated) {
          sessionStorage.setItem('shopzo_shop_id', updated.id);
        } else {
          sessionStorage.removeItem('shopzo_shop_id');
        }
      }
    } catch (_) {}
  };

  const logout = () => {
    clearTabSessionStorage();
    window.location.hash = '';
    setToken(null);
    setUser(null);
    setCurrentShop(null);
    setShops([]);
  };

  const switchShop = (shopId: string) => {
    const target = shops.find((s) => s.id === shopId);
    if (target) {
      setCurrentShop(target);
      sessionStorage.setItem('shopzo_shop_id', target.id);
    }
  };

  const hasPermission = useCallback(
    (required: string | string[]) => hasShopPermission(currentShop, required),
    [currentShop]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        shops,
        currentShop,
        token,
        isAuthenticated: !!user && !!token,
        isLoading,
        isOwner: isShopOwner(currentShop),
        hasPermission,
        login,
        register,
        resetPassword,
        createShop,
        selectShop,
        switchShop,
        refreshShops,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
