import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  BarChart3,
  Bell,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ShieldCheck,
  Tags,
  X,
} from 'lucide-react';
import {
  apiFetch,
  refreshSession,
  setAuthToken,
  setOnUnauthorized,
} from './lib/api';
import {
  ROLE_PRESETS,
  type Product,
  type PublicUser,
  type StockMovementType,
} from './types';
import { BrandLogo } from './components/BrandLogo';
import { AuthView } from './components/AuthView';
import { DashboardView } from './components/DashboardView';
import { ProductsView } from './components/ProductsView';
import { StockMovementsView } from './components/StockMovementsView';
import { ReportsView } from './components/ReportsView';
import { UsersView } from './components/UsersView';
import { AuditLogsView } from './components/AuditLogsView';
import { MovementModal } from './components/MovementModal';
import { CategoriesView } from './components/CategoriesView';

type NavTab = 'dashboard' | 'products' | 'categories' | 'movements' | 'reports' | 'users' | 'audit';

const TAB_TITLES: Record<NavTab, string> = {
  dashboard: 'Visão Geral',
  products: 'Produtos & Estoque',
  categories: 'Categorias',
  movements: 'Baixa & Movimentações',
  reports: 'Relatórios & Lucro Mensal',
  users: 'Usuários & Permissões',
  audit: 'Logs de Auditoria',
};

export default function App() {
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [hasEnvAdminPasscode, setHasEnvAdminPasscode] = useState(false);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [canViewCost, setCanViewCost] = useState(false);
  const [productsLoading, setProductsLoading] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const [movementModalOpen, setMovementModalOpen] = useState(false);
  const [movementModalType, setMovementModalType] = useState<StockMovementType>('VENDA');
  const [movementProductId, setMovementProductId] = useState<string | undefined>(undefined);

  const checkAuthStatus = useCallback(async () => {
    setAuthStatusLoading(true);
    try {
      const restoredAccessToken = await refreshSession();
      if (restoredAccessToken) {
        setAuthToken(restoredAccessToken);
        const session = await apiFetch<{ user: PublicUser }>('/api/auth/me');
        setCurrentUser(session.user);
      }
      const status = await apiFetch<{
        needsBootstrap: boolean;
        hasEnvAdminPasscode: boolean;
      }>('/api/auth/status');
      setNeedsBootstrap(status.needsBootstrap);
      setHasEnvAdminPasscode(status.hasEnvAdminPasscode);
    } catch {
      setNeedsBootstrap(false);
    } finally {
      setAuthStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => {
      setCurrentUser(null);
      setProducts([]);
      checkAuthStatus();
    });
    checkAuthStatus();
    return () => setOnUnauthorized(null);
  }, [checkAuthStatus]);

  const loadProducts = useCallback(async () => {
    if (!currentUser) return;
    setProductsLoading(true);
    try {
      const res = await apiFetch<{ products: Product[]; canViewCost: boolean }>('/api/products');
      setProducts(res.products);
      setCanViewCost(res.canViewCost);
    } catch {
      // handled gracefully by views
    } finally {
      setProductsLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (currentUser) {
      loadProducts();
    }
  }, [currentUser, refreshTrigger, loadProducts]);

  // Close notifications dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotificationsOpen(false);
      }
    }
    if (notificationsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [notificationsOpen]);

  const lowStockAlerts = useMemo(() => {
    return products
      .filter((p) => p.active && p.stock <= p.minStock)
      .sort((a, b) => a.stock - b.stock);
  }, [products]);

  const allowedNavItems = useMemo(() => {
    if (!currentUser) return [];
    const p = currentUser.permissions;
    const items: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [];

    if (p.viewDashboard) {
      items.push({ id: 'dashboard', label: 'Visão Geral', icon: LayoutDashboard });
    }
    if (p.viewProducts || p.manageProducts) {
      items.push({ id: 'products', label: 'Produtos & Estoque', icon: Package });
    }
    if (p.viewProducts || p.manageProducts) {
      items.push({ id: 'categories', label: 'Categorias', icon: Tags });
    }
    if (p.stockWriteOff || p.stockEntry || p.viewProducts) {
      items.push({ id: 'movements', label: 'Baixa & Movimentações', icon: ArrowDownRight });
    }
    if (p.viewReports) {
      items.push({ id: 'reports', label: 'Relatórios & Lucro', icon: BarChart3 });
    }
    if (p.manageUsers) {
      items.push({ id: 'users', label: 'Usuários & Permissões', icon: ShieldCheck });
    }
    if (p.viewAuditLogs) {
      items.push({ id: 'audit', label: 'Logs de Auditoria', icon: ClipboardList });
    }
    return items;
  }, [currentUser]);

  useEffect(() => {
    if (allowedNavItems.length > 0 && !allowedNavItems.some((i) => i.id === activeTab)) {
      setActiveTab(allowedNavItems[0].id);
    }
  }, [allowedNavItems, activeTab]);

  async function refreshCurrentUser() {
    try {
      const res = await apiFetch<{ user: PublicUser }>('/api/auth/me');
      setCurrentUser(res.user);
    } catch {
      // handled by onUnauthorized if invalid
    }
  }

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore error during logout
    } finally {
      setAuthToken(null);
      setCurrentUser(null);
      setProducts([]);
      setNotificationsOpen(false);
      checkAuthStatus();
    }
  }

  function openMovementModal(type: StockMovementType, productId?: string) {
    setMovementModalType(type);
    setMovementProductId(productId);
    setMovementModalOpen(true);
    setNotificationsOpen(false);
  }

  function triggerGlobalRefresh() {
    setRefreshTrigger((prev) => prev + 1);
  }

  if (authStatusLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Carregando sistema Fórmula Plus...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthView
        onAuthenticated={(user) => {
          setNeedsBootstrap(false);
          setCurrentUser(user);
        }}
      />
    );
  }

  const canDoMovement =
    currentUser.permissions.stockWriteOff || currentUser.permissions.stockEntry;

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-5 flex items-center border-b border-slate-200 shrink-0">
          <BrandLogo size="md" />
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Navegação Principal">
          {allowedNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-emerald-700' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 bg-slate-50/60">
          <div className="min-w-0 mb-3">
            <p className="text-sm font-medium text-slate-900 truncate">{currentUser.name}</p>
            <p className="text-xs text-slate-500 truncate">
              {ROLE_PRESETS[currentUser.role]?.label ?? currentUser.role}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            Encerrar Sessão
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/45"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white border-r border-slate-200 flex flex-col h-full z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <BrandLogo size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {allowedNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <p className="text-sm font-medium text-slate-900 truncate">{currentUser.name}</p>
              <p className="text-xs text-slate-500 mb-3">
                {ROLE_PRESETS[currentUser.role]?.label ?? currentUser.role}
              </p>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                <LogOut className="h-3.5 w-3.5" />
                Encerrar Sessão
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 whitespace-nowrap hidden sm:inline">Fórmula Plus</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">
               {TAB_TITLES[activeTab]} 
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Functional Low-Stock Notification Bell */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotificationsOpen((v) => !v)}
                aria-label={`Notificações de estoque baixo (${lowStockAlerts.length})`}
                
                className="cursor-pointer relative inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Bell className="h-4 w-4 text-slate-600" />
                <span className="hidden sm:inline">Alertas</span> 

                <span
                  className={`font-mono tabular-nums font-semibold ${
                    lowStockAlerts.length > 0 ? 'text-amber-700' : 'text-slate-500'
                  }`}
                >
                  {lowStockAlerts.length}
                </span>
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        Notificações de Estoque Baixo
                      </p>
                      <p className="text-xs text-slate-500">
                        Produtos iguais ou abaixo do estoque mínimo
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-semibold text-amber-700">
                      {lowStockAlerts.length}
                    </span>
                  </div>

                  {lowStockAlerts.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Nenhum alerta no momento. Todos os itens estão acima do mínimo.
                    </div>
                  ) : (
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {lowStockAlerts.map((item) => {
                        const isOut = item.stock === 0;
                        return (
                          <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <AlertTriangle
                                  className={`h-3.5 w-3.5 shrink-0 ${
                                    isOut ? 'text-red-600' : 'text-amber-600'
                                  }`}
                                />
                                <p className="text-xs font-medium text-slate-900 truncate">
                                  {item.name}
                                </p>
                              </div>
                              <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5 pl-5">
                                {item.sku} · Saldo: {item.stock} / Mín: {item.minStock}
                              </p>
                            </div>
                            {currentUser.permissions.stockEntry && (
                              <button
                                type="button"
                                onClick={() => openMovementModal('ENTRADA', item.id)}
                                className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md whitespace-nowrap shrink-0"
                              >
                                Repor
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {currentUser.permissions.viewProducts && (
                    <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setNotificationsOpen(false);
                          setActiveTab('products');
                        }}
                        className="text-xs font-medium text-sky-800 hover:underline"
                      >
                        Abrir catálogo de produtos
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {canDoMovement && (
              <button
                type="button"
                onClick={() =>
                  openMovementModal(currentUser.permissions.stockWriteOff ? 'VENDA' : 'ENTRADA')
                }
                className=" cursor-pointer inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowDownRight className="h-3.5 w-3.5" />
                {currentUser.permissions.stockWriteOff ? 'Registrar Baixa' : 'Registrar Entrada'}
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-8 max-w-[1400px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              currentUser={currentUser}
              refreshTrigger={refreshTrigger}
              onOpenMovementModal={openMovementModal}
              onNavigate={(t) => setActiveTab(t)}
            />
          )}

          {activeTab === 'products' && (
            <ProductsView
              products={products}
              canViewCost={canViewCost}
              currentUser={currentUser}
              loading={productsLoading}
              onRefresh={triggerGlobalRefresh}
              onOpenMovementModal={openMovementModal}
            />
          )}

          {activeTab === 'categories' && (currentUser.permissions.viewProducts || currentUser.permissions.manageProducts) && (
            <CategoriesView
              currentUser={currentUser}
              onCategoryAdded={triggerGlobalRefresh}
            />
          )}

          {activeTab === 'movements' && (
            <StockMovementsView
              products={products}
              currentUser={currentUser}
              refreshTrigger={refreshTrigger}
              onOpenMovementModal={openMovementModal}
            />
          )}

          {activeTab === 'reports' && currentUser.permissions.viewReports && (
            <ReportsView refreshTrigger={refreshTrigger} />
          )}

          {activeTab === 'users' && currentUser.permissions.manageUsers && (
            <UsersView
              currentUser={currentUser}
              onUserUpdated={() => {
                refreshCurrentUser();
                triggerGlobalRefresh();
              }}
            />
          )}

          {activeTab === 'audit' && currentUser.permissions.viewAuditLogs && (
            <AuditLogsView refreshTrigger={refreshTrigger} />
          )}
        </main>
      </div>

      <MovementModal
        open={movementModalOpen}
        initialType={movementModalType}
        initialProductId={movementProductId}
        products={products}
        currentUser={currentUser}
        onClose={() => setMovementModalOpen(false)}
        onSuccess={triggerGlobalRefresh}
      />
    </div>
  );
}
