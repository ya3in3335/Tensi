import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { mediaUrl } from '../lib/data';
import { fromPrice, inStock, isPackages, isPerUnit, type Product } from '../lib/models';
import { dzd, friendly, usd } from '../lib/format';

// ------------------------------------------------------------------ icons (inline SVG, no icon font)
const P: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  cart: 'M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.76L21 8H6.2M9 20.5a1 1 0 1 0 0-.01M18 20.5a1 1 0 1 0 0-.01',
  chat: 'M4 5h16v11H8l-4 4z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm5-2 5 5',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zm4 4a2 2 0 0 0 4 0',
  back: 'M5 12h14M13 6l6 6-6 6',
  chevron: 'M15 6l-6 6 6 6',
  heart: 'M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z',
  gaming: 'M7 9h10a4 4 0 0 1 3.9 4.9l-.6 2.6a2 2 0 0 1-3.4.9L15 15H9l-1.9 2.4a2 2 0 0 1-3.4-.9l-.6-2.6A4 4 0 0 1 7 9zm1 2v3m-1.5-1.5h3M16 12h.01M17.5 13.5h.01',
  subscriptions: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm-2 5.5v7l6-3.5z',
  accounts: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm0 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm-5.5 10.5a7 7 0 0 1 11 0',
  p2p: 'M9 6v12M12 4v2m0 12v2M9 6h5a3 3 0 0 1 0 6H9m0 0h6a3 3 0 0 1 0 6H9',
  other: 'M5 5h3v3H5zM10.5 5h3v3h-3zM16 5h3v3h-3zM5 10.5h3v3H5zM10.5 10.5h3v3h-3zM16 10.5h3v3h-3zM5 16h3v3H5zM10.5 16h3v3h-3zM16 16h3v3h-3z',
  bag: 'M5 8h14l-1 13H6zm4 0V6a3 3 0 0 1 6 0v2',
  store: 'M4 9l1.5-5h13L20 9M4 9h16M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5 11v9h14v-9',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  clip: 'M20 11.5 12 19.5a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17.2a1.7 1.7 0 0 1-2.4-2.4L15 7',
  send: 'M4 12 20 4l-6 16-3-7z',
  check: 'M5 12.5 10 17 19 7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  google: '',
  info: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm0 7v6m0-9h.01',
  shield: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z',
  support: 'M4 13v-1a8 8 0 0 1 16 0v1M4 13v3a2 2 0 0 0 2 2h1v-6H6a2 2 0 0 0-2 2zm16 0v3a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2zM17 18a4 4 0 0 1-4 3h-1',
  pdf: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h4',
  share: 'M12 3v12M8 7l4-4 4 4M5 13v7h14v-7',
  close: 'M6 6l12 12M18 6 6 18',
};
export function Icon({ name, size = 22, className, stroke = 2 }: { name: string; size?: number; className?: string; stroke?: number }) {
  if (name === 'google') return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round"
      strokeLinejoin="round" className={className} aria-hidden>
      <path d={P[name] ?? P.other} />
    </svg>
  );
}

// ------------------------------------------------------------------ category palette (same as the app theme)
export const PALETTE: Record<string, [string, string, string]> = {
  gaming: ['#FF9A1F', '#B4400B', '#FFB547'], orange: ['#FF9A1F', '#B4400B', '#FFB547'],
  subscriptions: ['#2F6BFF', '#13286E', '#6EA0FF'], blue: ['#2F6BFF', '#13286E', '#6EA0FF'],
  accounts: ['#9B4DFF', '#41167F', '#C08BFF'], purple: ['#9B4DFF', '#41167F', '#C08BFF'],
  p2p: ['#22C55E', '#0B5A33', '#6EE7A0'], green: ['#22C55E', '#0B5A33', '#6EE7A0'],
  other: ['#14B8E6', '#173E8F', '#67D8FF'], cyan: ['#14B8E6', '#173E8F', '#67D8FF'],
};
export const palette = (k?: string | null) => PALETTE[k ?? ''] ?? ['#A64BFF', '#762BDE', '#A64BFF'];
export const gradient = (k?: string | null) => { const [a, b] = palette(k); return `linear-gradient(135deg, ${a}, ${b})`; };
export const ICON_KEYS = ['gaming', 'subscriptions', 'accounts', 'p2p', 'other'];

export function CatBadge({ k, icon, size = 52 }: { k?: string | null; icon?: string | null; size?: number }) {
  const ic = icon ?? k;
  return (
    <span className="cat-badge" style={{ width: size, height: size, background: gradient(k) }}>
      <Icon name={ICON_KEYS.includes(ic ?? '') ? ic! : 'other'} size={size * 0.48} />
    </span>
  );
}

// ------------------------------------------------------------------ images stored as https or media:<id>
export function Img({ src, alt, className, fallbackKey }: { src?: string | null; alt: string; className?: string; fallbackKey?: string | null }) {
  const [url, setUrl] = useState<string | null>(src && /^https:/.test(src) ? src : null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true; setFailed(false);
    if (!src) { setUrl(null); return; }
    mediaUrl(src).then((u) => live && setUrl(u), () => live && setFailed(true));
    return () => { live = false; };
  }, [src]);
  if (!src || failed) return (
    <div className={`img-fallback ${className ?? ''}`} style={{ background: gradient(fallbackKey) }} role="img" aria-label={alt}>
      <Icon name={ICON_KEYS.includes(fallbackKey ?? '') ? fallbackKey! : 'bag'} size={34} />
    </div>
  );
  if (!url) return <div className={`img-fallback shimmer ${className ?? ''}`} />;
  return <img src={url} alt={alt} className={className} loading="lazy" onError={() => setFailed(true)} />;
}

// ------------------------------------------------------------------ product card
export function ProductCard({ p, catKey, fav, onFav, onAdd }: {
  p: Product; catKey?: string | null; fav?: boolean; onFav?: () => void; onAdd?: () => void;
}) {
  const [u, d] = fromPrice(p);
  const from = isPackages(p) || isPerUnit(p);
  return (
    <div className="pcard">
      <Link to={`/product/${p.id}`} className="pcard-img">
        <Img src={p.images[0]} alt={p.name} fallbackKey={catKey ?? p.categoryId} />
        {!inStock(p) && <span className="pill pill-danger pcard-tag">غير متوفر</span>}
      </Link>
      {onFav && (
        <button className={`fav-btn ${fav ? 'on' : ''}`} onClick={onFav} aria-label="المفضلة"><Icon name="heart" size={18} /></button>
      )}
      <Link to={`/product/${p.id}`} className="pcard-body">
        <div className="pcard-name">{p.name}</div>
        <div className="pcard-price">{from && <small>ابتداءً من </small>}{usd(u)}</div>
        <div className="muted small">{dzd(d)}</div>
      </Link>
      {onAdd && inStock(p) && (
        <button className="pcard-add" onClick={onAdd} aria-label="أضف إلى السلة"><Icon name={from || p.inputLabel ? 'chevron' : 'plus'} size={18} /></button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ small pieces
export const Spinner = ({ label }: { label?: string }) => (
  <div className="center-box"><span className="spinner" />{label && <p className="muted">{label}</p>}</div>
);
export function Empty({ icon, title, text, action }: { icon: string; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon"><Icon name={icon} size={34} /></span>
      <h3>{title}</h3>
      {text && <p className="muted">{text}</p>}
      {action}
    </div>
  );
}
export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return <Empty icon="info" title="حدث خطأ" text={friendly(error)} action={onRetry && <button className="btn btn-secondary" onClick={onRetry}>إعادة المحاولة</button>} />;
}
export function TopBar({ title, back = true, actions }: { title: string; back?: boolean; actions?: ReactNode }) {
  const nav = useNavigate();
  return (
    <div className="topbar">
      {back && <button className="icon-btn" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))} aria-label="رجوع"><Icon name="back" /></button>}
      <h1>{title}</h1>
      <div className="topbar-actions">{actions}</div>
    </div>
  );
}
export function Row({ label, value, color }: { label: string; value: ReactNode; color?: string }) {
  return <div className="info-row"><span className="muted">{label}</span><span style={color ? { color } : undefined}>{value}</span></div>;
}

/** Loads async data with loading / error / reload. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ loading: boolean; data?: T; error?: unknown }>({ loading: true });
  const seq = useRef(0);
  const load = useCallback((silent = false) => {
    const n = ++seq.current;
    if (!silent) setState((s) => ({ ...s, loading: true, error: undefined }));
    fn().then((data) => n === seq.current && setState({ loading: false, data }), (error) => n === seq.current && setState({ loading: false, error }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

// ------------------------------------------------------------------ toasts
const ToastCtx = createContext<(m: string) => void>(() => undefined);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ t: string; k: number } | null>(null);
  const show = useCallback((t: string) => setMsg({ t, k: Date.now() }), []);
  useEffect(() => { if (!msg) return; const h = setTimeout(() => setMsg(null), 3200); return () => clearTimeout(h); }, [msg]);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && <div className="toast" key={msg.k} role="status">{msg.t}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

export function Logo({ small }: { small?: boolean }) {
  return <img src="/img/logo.webp" alt="MED-K" className={small ? 'logo logo-sm' : 'logo'} width={small ? 56 : 120} height={small ? 50 : 108} />;
}
