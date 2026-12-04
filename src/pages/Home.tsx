import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { banners, categories, favoriteIds, latestProducts, setFavorite } from '../lib/data';
import { addToCart } from '../lib/cart';
import { useAuth } from '../lib/auth';
import { friendly } from '../lib/format';
import { isPackages, isPerUnit, type Product } from '../lib/models';
import { ANDROID_APK_URL } from '../lib/firebase';
import { CatBadge, Icon, Img, ProductCard, Spinner, useAsync, useToast, gradient } from '../components/ui';

/** Favorites + quick "add to cart" shared by every product grid. */
export function useProductActions() {
  const { profile } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [favs, setFavs] = useState<Set<string>>(new Set());
  useEffect(() => { if (profile) favoriteIds().then(setFavs, () => undefined); else setFavs(new Set()); }, [profile?.id]);
  return {
    favs,
    async toggleFav(p: Product) {
      if (!profile) { nav(`/login?next=/product/${p.id}`); return; }
      const on = !favs.has(p.id);
      setFavs((s) => { const n = new Set(s); if (on) n.add(p.id); else n.delete(p.id); return n; });
      try { await setFavorite(p.id, on); } catch (e) { toast(friendly(e)); }
    },
    add(p: Product) {
      if (isPackages(p) || isPerUnit(p) || p.inputLabel) { nav(`/product/${p.id}`); return; }
      if (addToCart(p, 1)) toast('تمت الإضافة إلى السلة');
    },
  };
}

export function InstallCard() {
  const [ios] = useState(() => /iphone|ipad|ipod/i.test(navigator.userAgent));
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone;
  if (standalone) return null;
  return (
    <div className="card install-card">
      <div className="install-text">
        <strong>ثبّت MED-K على جهازك</strong>
        {ios
          ? <span className="muted small">على iPhone: اضغط زر المشاركة <Icon name="share" size={15} /> في Safari ثم «إضافة إلى الشاشة الرئيسية».</span>
          : <span className="muted small">أندرويد: حمّل التطبيق الرسمي. iPhone والكمبيوتر: استعمل الموقع مباشرة أو أضفه للشاشة الرئيسية.</span>}
      </div>
      {!ios && <a className="btn btn-primary btn-sm" href={ANDROID_APK_URL}><Icon name="download" size={18} />تطبيق أندرويد</a>}
    </div>
  );
}

export default function Home() {
  const cats = useAsync(() => categories(), []);
  const ban = useAsync(() => banners().catch(() => []), []);
  const latest = useAsync(() => latestProducts(12).catch(() => []), []);
  const act = useProductActions();
  const nav = useNavigate();
  const [slide, setSlide] = useState(0);
  const bl = ban.data ?? [];
  useEffect(() => { if (bl.length < 2) return; const t = setInterval(() => setSlide((s) => (s + 1) % bl.length), 5000); return () => clearInterval(t); }, [bl.length]);

  return (
    <div className="page">
      <div className="home-head">
        <div className="brandline">
          <span className="wordmark">MED-K</span><span className="muted">×</span><span className="appnova"><b>app</b>nova</span>
        </div>
        <p className="muted small">Digital Services Marketplace · بالتعاون مع فريق appnova dz</p>
      </div>

      <button className="search-bar" onClick={() => nav('/search')}>
        <Icon name="search" size={20} /><span>ابحث عن لعبة، اشتراك أو خدمة…</span>
      </button>

      {bl.length > 0 ? (
        <div className="banner-wrap">
          {bl.map((b, i) => (
            <Link key={b.id} to={b.categorySlug ? `/category/${b.categorySlug}` : '/categories'} className={`banner ${i === slide ? 'on' : ''}`}
              style={{ background: gradient(b.categorySlug) }}>
              {b.imageUrl && <Img src={b.imageUrl} alt={b.title} className="banner-img" />}
              <div className="banner-text"><h2>{b.title}</h2>{b.subtitle && <p>{b.subtitle}</p>}</div>
            </Link>
          ))}
          {bl.length > 1 && <div className="dots">{bl.map((b, i) => <i key={b.id} className={i === slide ? 'on' : ''} onClick={() => setSlide(i)} />)}</div>}
        </div>
      ) : (
        <div className="hero">
          <div>
            <h2>مرحباً بك في MED-K</h2>
            <p>كل خدماتك الرقمية في مكان واحد</p>
            <Link to="/categories" className="btn btn-white">تصفح الخدمات <Icon name="back" size={18} /></Link>
          </div>
          <span className="hero-ic"><Icon name="bag" size={52} /></span>
        </div>
      )}

      <div className="sec-head"><h2>خدماتنا الرئيسية</h2><Link to="/categories" className="link">عرض الكل</Link></div>
      {cats.loading ? <Spinner /> : (
        <div className="cat-list">
          {(cats.data ?? []).map((c) => (
            <Link key={c.id} to={`/category/${c.slug}`} className="cat-row">
              <CatBadge k={c.colorKey ?? c.slug} icon={c.slug} />
              <div className="grow"><div className="cat-name">{c.name}</div>{c.description && <div className="muted small">{c.description}</div>}</div>
              <Icon name="chevron" className="muted" />
            </Link>
          ))}
        </div>
      )}

      {(latest.data?.length ?? 0) > 0 && (
        <>
          <div className="sec-head"><h2>أحدث المنتجات</h2><Link to="/search" className="link">بحث</Link></div>
          <div className="grid">
            {latest.data!.map((p) => (
              <ProductCard key={p.id} p={p} fav={act.favs.has(p.id)} onFav={() => act.toggleFav(p)} onAdd={() => act.add(p)} />
            ))}
          </div>
        </>
      )}

      <InstallCard />
    </div>
  );
}
