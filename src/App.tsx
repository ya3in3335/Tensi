import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { cartCount, useCart } from './lib/cart';
import { startNotifications, stopNotifications, useNotifications } from './lib/notifications';
import { Icon, Logo, Spinner, ToastProvider } from './components/ui';
import Home from './pages/Home';
import { Categories, CategoryPage, SectionPage, SellerStore, SearchPage } from './pages/Catalog';
import ProductPage from './pages/Product';
import CartPage from './pages/Cart';
import { OrderPage, OrdersPage } from './pages/Orders';
import { ChatPage, ChatsPage } from './pages/Chat';
import { AboutPage, FavoritesPage, NotificationsPage, PrivacyPage, ProfilePage } from './pages/Profile';
import { AuthPage, VerifyPage } from './pages/Auth';
import {
  AdminBanners, AdminCategories, AdminCustomers, AdminP2p, AdminProducts, AdminSections, AdminStaff, ProductEditor, StaffDetail, Wallet, WorkspaceHome,
} from './pages/Workspace';

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

/** Pages that need an account: show the sign-in page, then come back. */
function Private({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const loc = useLocation();
  if (state.kind === 'loading') return <Spinner />;
  if (state.kind === 'verify') return <VerifyPage />;
  if (state.kind !== 'signedIn') return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <>{children}</>;
}

/** Seller / owner pages: other accounts are sent home. */
function Team({ children, owner, perm }: { children: ReactNode; owner?: boolean; perm?: 'manageProducts' | 'manageP2p' }) {
  const { profile } = useAuth();
  return (
    <Private>
      {profile && profile.role !== 'customer' && (!owner || profile.role === 'owner') && (!perm || profile.role === 'owner' || profile.perms[perm])
        ? <>{children}</> : <Navigate to="/" replace />}
    </Private>
  );
}

function NotificationsBridge() {
  const { profile } = useAuth();
  useEffect(() => {
    if (profile) startNotifications(profile.id, profile.role); else stopNotifications();
    return () => stopNotifications();
  }, [profile?.id, profile?.role]);
  return null;
}

const TABS = [
  { to: '/', icon: 'home', label: 'الرئيسية', end: true },
  { to: '/categories', icon: 'grid', label: 'الأقسام' },
  { to: '/cart', icon: 'cart', label: 'السلة' },
  { to: '/chats', icon: 'chat', label: 'المحادثات' },
  { to: '/profile', icon: 'user', label: 'حسابي' },
];

function Badge({ n }: { n: number }) { return n > 0 ? <span className="badge">{n > 99 ? '99+' : n}</span> : null; }

function Shell({ children }: { children: ReactNode }) {
  const cart = useCart();
  const { unread, unreadChats } = useNotifications();
  const { profile, state } = useAuth();
  const loc = useLocation();
  const hideTabs = /^\/(chat|login|register)\b/.test(loc.pathname) || loc.pathname.startsWith('/chat/');
  const counts: Record<string, number> = { '/cart': cartCount(cart), '/chats': unreadChats };
  return (
    <div className="shell">
      <header className="desk-header">
        <Link to="/" className="brand"><Logo small /><span>MED-K</span></Link>
        <nav>
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end} className="desk-link">
              <Icon name={t.icon} size={19} />{t.label}<Badge n={counts[t.to] ?? 0} />
            </NavLink>
          ))}
        </nav>
        <div className="desk-actions">
          <Link to="/search" className="icon-btn" aria-label="بحث"><Icon name="search" /></Link>
          {profile && <Link to="/notifications" className="icon-btn" aria-label="الإشعارات"><Icon name="bell" /><Badge n={unread} /></Link>}
          {state.kind === 'signedOut' && <Link to="/login" className="btn btn-primary btn-sm">تسجيل الدخول</Link>}
        </div>
      </header>
      <main className={hideTabs ? 'main no-tabs' : 'main'}>{children}</main>
      {!hideTabs && (
        <nav className="tabbar">
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end} className="tab">
              <span className="tab-ic"><Icon name={t.icon} size={22} /><Badge n={counts[t.to] ?? 0} /></span>
              <span>{t.label}</span>
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <NotificationsBridge />
          <ScrollTop />
          <Shell>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/categories" element={<Categories />} />
              <Route path="/category/:slug" element={<CategoryPage />} />
              <Route path="/section/:id" element={<SectionPage />} />
              <Route path="/product/:id" element={<ProductPage />} />
              <Route path="/store/:id" element={<SellerStore />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/login" element={<AuthPage mode="login" />} />
              <Route path="/register" element={<AuthPage mode="register" />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/orders" element={<Private><OrdersPage /></Private>} />
              <Route path="/order/:id" element={<Private><OrderPage /></Private>} />
              <Route path="/chats" element={<Private><ChatsPage /></Private>} />
              <Route path="/chat/:id" element={<Private><ChatPage /></Private>} />
              <Route path="/favorites" element={<Private><FavoritesPage /></Private>} />
              <Route path="/notifications" element={<Private><NotificationsPage /></Private>} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/workspace" element={<Team><WorkspaceHome /></Team>} />
              <Route path="/workspace/products" element={<Team perm="manageProducts"><AdminProducts /></Team>} />
              <Route path="/workspace/product/:id" element={<Team perm="manageProducts"><ProductEditor /></Team>} />
              <Route path="/workspace/wallet" element={<Team><Wallet /></Team>} />
              <Route path="/workspace/p2p" element={<Team perm="manageP2p"><AdminP2p /></Team>} />
              <Route path="/workspace/staff" element={<Team owner><AdminStaff /></Team>} />
              <Route path="/workspace/staff/:id" element={<Team owner><StaffDetail /></Team>} />
              <Route path="/workspace/customers" element={<Team owner><AdminCustomers /></Team>} />
              <Route path="/workspace/categories" element={<Team owner><AdminCategories /></Team>} />
              <Route path="/workspace/sections" element={<Team owner><AdminSections /></Team>} />
              <Route path="/workspace/banners" element={<Team owner><AdminBanners /></Team>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Shell>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
