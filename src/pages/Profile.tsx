import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isPasswordAccount, useAuth } from '../lib/auth';
import { favorites } from '../lib/data';
import { formatShort, friendly } from '../lib/format';
import { ANDROID_APK_URL } from '../lib/firebase';
import { markAllRead, markRead, useNotifications } from '../lib/notifications';
import { Empty, ErrorBox, Icon, Logo, ProductCard, Spinner, TopBar, useAsync, useToast } from '../components/ui';
import { InstallCard, useProductActions } from './Home';

const ROLE: Record<string, string> = { owner: 'المالك', staff: 'بائع', customer: 'عميل' };

function useTheme() {
  const [t, setT] = useState(() => document.documentElement.dataset.theme ?? 'dark');
  return [t, () => {
    const n = t === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = n;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', n === 'dark' ? '#080808' : '#F6F4FA');
    try { localStorage.setItem('medk_theme', n); } catch { /* ignore */ }
    setT(n);
  }] as const;
}

function Item({ to, icon, label, onClick, danger, badge }: { to?: string; icon: string; label: string; onClick?: () => void; danger?: boolean; badge?: number }) {
  const inner = <><Icon name={icon} size={20} /><span className="grow">{label}</span>{!!badge && <span className="badge static">{badge}</span>}<Icon name="chevron" size={18} className="muted" /></>;
  return to ? <Link to={to} className={`menu-item ${danger ? 'danger' : ''}`}>{inner}</Link>
    : <button className={`menu-item ${danger ? 'danger' : ''}`} onClick={onClick}>{inner}</button>;
}

export function ProfilePage() {
  const auth = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const { unread } = useNotifications();
  const [theme, toggleTheme] = useTheme();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [pw, setPw] = useState<{ cur: string; next: string } | null>(null);
  const p = auth.profile;
  const notifSupported = 'Notification' in window;
  const [notifPerm, setNotifPerm] = useState(notifSupported ? Notification.permission : 'denied');

  if (auth.state.kind === 'loading') return <Spinner />;
  return (
    <div className="page narrow">
      <TopBar title="حسابي" back={false} />
      {!p ? (
        <div className="card center">
          <Logo />
          <h2>مرحباً بك في MED-K</h2>
          <p className="muted">سجّل الدخول لإتمام الطلبات، متابعتها والتواصل مع البائعين.</p>
          {auth.state.kind === 'failed' && <ErrorBox error={new Error(auth.state.message)} onRetry={auth.retry} />}
          <Link to="/login" className="btn btn-primary block">تسجيل الدخول</Link>
          <Link to="/register" className="btn btn-secondary block">إنشاء حساب</Link>
        </div>
      ) : (
        <div className="card profile-card">
          <span className="avatar big">{(p.fullName || p.email || '؟').slice(0, 1).toUpperCase()}</span>
          <div className="grow min0">
            {editing ? (
              <form className="inline-form" onSubmit={async (e) => {
                e.preventDefault(); const n = name.trim(); if (n.length < 2) return;
                try { await auth.updateName(n.slice(0, 80)); setEditing(false); toast('تم حفظ الاسم'); } catch (er) { toast(friendly(er)); }
              }}>
                <input className="input" autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
                <button className="btn btn-primary btn-sm">حفظ</button>
              </form>
            ) : (
              <h2 className="ellipsis">{p.fullName || 'مستخدم'} <button className="link small" onClick={() => { setName(p.fullName ?? ''); setEditing(true); }}>تعديل</button></h2>
            )}
            <div className="muted small ellipsis" dir="ltr">{p.email}</div>
            <span className="pill accent">{ROLE[p.role]}</span>
          </div>
        </div>
      )}

      {p && p.role !== 'customer' && (
        <Link to="/workspace" className="card workspace-cta">
          <span className="tile-ic"><Icon name="grid" /></span>
          <span className="grow"><strong>{p.role === 'owner' ? 'لوحة التحكم' : 'مساحة البائع'}</strong>
            <span className="muted small block-txt">{p.role === 'owner' ? 'الطلبات، المنتجات، البائعون، الأقسام، البانرات، الدفع والعمولات' : 'طلباتك، منتجاتك، طرق الدفع والعمولة'}</span></span>
          <Icon name="chevron" />
        </Link>
      )}

      <div className="menu">
        {p && <>
          <Item to="/orders" icon="receipt" label={p.role === 'customer' ? 'طلباتي' : 'الطلبات'} />
          <Item to="/chats" icon="chat" label="المحادثات" />
          <Item to="/notifications" icon="bell" label="الإشعارات" badge={unread} />
          <Item to="/favorites" icon="heart" label="المفضلة" />
        </>}
        <Item icon={theme === 'dark' ? 'sun' : 'moon'} label={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'} onClick={toggleTheme} />
        {p && notifSupported && notifPerm === 'default' && (
          <Item icon="bell" label="تفعيل إشعارات المتصفح" onClick={() => Notification.requestPermission().then(setNotifPerm)} />
        )}
      </div>

      {p && isPasswordAccount(auth.user) && (
        <div className="menu">
          {!pw ? <Item icon="shield" label="تغيير كلمة المرور" onClick={() => setPw({ cur: '', next: '' })} /> : (
            <form className="card" onSubmit={async (e) => {
              e.preventDefault();
              if (pw.next.length < 6) { toast('كلمة المرور ضعيفة (6 أحرف على الأقل).'); return; }
              try { await auth.changePassword(pw.cur, pw.next); setPw(null); toast('تم تغيير كلمة المرور'); } catch (er) { toast(friendly(er)); }
            }}>
              <h3>تغيير كلمة المرور</h3>
              <input className="input" type="password" dir="ltr" placeholder="كلمة المرور الحالية" autoComplete="current-password" value={pw.cur} onChange={(e) => setPw({ ...pw, cur: e.target.value })} />
              <input className="input" type="password" dir="ltr" placeholder="كلمة المرور الجديدة" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
              <div className="row-btns"><button className="btn btn-primary">حفظ</button><button type="button" className="btn btn-secondary" onClick={() => setPw(null)}>إلغاء</button></div>
            </form>
          )}
        </div>
      )}

      <div className="menu">
        <Item to="/about" icon="info" label="عن MED-K" />
        <Item to="/privacy" icon="shield" label="سياسة الخصوصية" />
        <a className="menu-item" href={ANDROID_APK_URL}><Icon name="download" size={20} /><span className="grow">تحميل تطبيق أندرويد</span><Icon name="chevron" size={18} className="muted" /></a>
        {p && <Item icon="logout" label="تسجيل الخروج" danger onClick={async () => { await auth.signOut(); nav('/'); }} />}
      </div>
      <InstallCard />
    </div>
  );
}

export function NotificationsPage() {
  const { list } = useNotifications();
  const nav = useNavigate();
  return (
    <div className="page narrow">
      <TopBar title="الإشعارات" actions={list.some((n) => !n.read) ? <button className="link small" onClick={markAllRead}>تعليم الكل كمقروء</button> : undefined} />
      {!list.length ? <Empty icon="bell" title="لا توجد إشعارات" text="ستصلك هنا تحديثات طلباتك والرسائل الجديدة." /> : (
        <div className="list">
          {list.map((n) => (
            <button key={n.id} className={`card notif ${n.read ? '' : 'unread'}`} onClick={() => { markRead(n.id); nav(n.conversationId ? `/chat/${n.conversationId}` : `/order/${n.orderId}`); }}>
              <Icon name={n.conversationId ? 'chat' : 'receipt'} className="accent" />
              <div className="grow min0"><div className="order-top"><strong>{n.title}</strong><span className="muted tiny">{formatShort(n.createdAt)}</span></div>
                {n.body && <div className="muted small ellipsis">{n.body}</div>}</div>
              {!n.read && <span className="dot" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function FavoritesPage() {
  const s = useAsync(() => favorites(), []);
  const act = useProductActions();
  const list = (s.data ?? []).filter((p) => act.favs.has(p.id));
  return (
    <div className="page">
      <TopBar title="المفضلة" />
      {s.loading ? <Spinner /> : s.error ? <ErrorBox error={s.error} onRetry={s.reload} /> : !list.length
        ? <Empty icon="heart" title="لا توجد منتجات مفضلة" text="اضغط على القلب في أي منتج لحفظه هنا." />
        : <div className="grid">{list.map((p) => <ProductCard key={p.id} p={p} fav onFav={() => act.toggleFav(p)} onAdd={() => act.add(p)} />)}</div>}
    </div>
  );
}

export function AboutPage() {
  return (
    <div className="page narrow">
      <TopBar title="عن MED-K" />
      <div className="card center"><Logo /><h2>MED-K — سوق الخدمات الرقمية</h2><p className="muted">بالتعاون مع فريق appnova dz</p></div>
      <div className="card">
        <p>MED-K منصة جزائرية تجمع خدماتك الرقمية في مكان واحد: شحن الألعاب، اشتراكات التطبيقات، شراء الحسابات، شراء وبيع العملات الرقمية P2P وخدمات أخرى.</p>
        <ul className="muted small">
          <li>كل طلب يُنفَّذ عبر محادثة خاصة مع بائع معتمد.</li>
          <li>الدفع مباشرة للبائع (بريدي موب، CCP، RedotPay، Binance Pay، USDT…) ثم رفع الوصل في صفحة الطلب.</li>
          <li>نفس حسابك يعمل على الموقع وعلى تطبيق أندرويد.</li>
        </ul>
      </div>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <div className="page narrow">
      <TopBar title="سياسة الخصوصية" />
      <div className="card prose">
        <h3>البيانات التي نجمعها</h3>
        <p className="muted">الاسم والبريد الإلكتروني عند إنشاء الحساب، الطلبات والرسائل والمرفقات التي ترسلها للبائعين، والمفضلة.</p>
        <h3>كيف نستعملها</h3>
        <p className="muted">لتنفيذ طلباتك والتواصل بينك وبين البائع المسؤول فقط. لا نبيع بياناتك ولا نشاركها مع أي طرف ثالث.</p>
        <h3>الحماية</h3>
        <p className="muted">البيانات محفوظة على خوادم Google Firebase، وقواعد الحماية تمنع أي مستخدم من رؤية طلبات أو محادثات غيره. السلة وتفضيلات العرض محفوظة في متصفحك فقط.</p>
        <h3>حذف الحساب</h3>
        <p className="muted">يمكنك طلب حذف حسابك وبياناتك بمراسلة الدعم من صفحة المحادثات.</p>
      </div>
    </div>
  );
}
