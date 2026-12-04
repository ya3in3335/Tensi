import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  allSections, categories, category, p2pAssets, productsByCategory, productsBySection, publicProfiles, search, section, sellerProducts,
  startConversation, displayName,
} from '../lib/data';
import { useAuth } from '../lib/auth';
import { dzd, formatDateTime, friendly } from '../lib/format';
import type { Category, Product, Section } from '../lib/models';
import { CatBadge, Empty, ErrorBox, Icon, Img, ProductCard, Spinner, TopBar, gradient, palette, useAsync, useToast } from '../components/ui';
import { useProductActions } from './Home';

function Grid({ list, catKey }: { list: Product[]; catKey?: string | null }) {
  const act = useProductActions();
  return (
    <div className="grid">
      {list.map((p) => <ProductCard key={p.id} p={p} catKey={catKey} fav={act.favs.has(p.id)} onFav={() => act.toggleFav(p)} onAdd={() => act.add(p)} />)}
    </div>
  );
}

/** Starts (or reopens) a chat with a seller; asks to sign in first. */
export function useStartChat() {
  const { profile } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    async start(productId: string | null, sectionId: string | null, subject: string, back: string) {
      if (!profile) { nav(`/login?next=${encodeURIComponent(back)}`); return; }
      setBusy(true);
      try { nav(`/chat/${await startConversation(productId, sectionId, subject)}`); } catch (e) { toast(friendly(e)); } finally { setBusy(false); }
    },
  };
}

export function Categories() {
  const s = useAsync(async () => ({ cats: await categories(), secs: await allSections() }), []);
  return (
    <div className="page">
      <TopBar title="الأقسام" back={false} />
      {s.loading ? <Spinner /> : s.error ? <ErrorBox error={s.error} onRetry={s.reload} /> : (
        <div className="cat-cards">
          {s.data!.cats.map((c) => (
            <Link key={c.id} to={`/category/${c.slug}`} className="cat-card" style={{ background: gradient(c.colorKey ?? c.slug) }}>
              <CatBadge k={c.slug} size={46} />
              <h3>{c.name}</h3>
              {c.description && <p>{c.description}</p>}
              <span className="small">{s.data!.secs.filter((x) => x.categoryId === c.id).length} قسم فرعي</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function CategoryPage() {
  const { slug = '' } = useParams();
  const s = useAsync(async () => {
    // category ids equal their slug, so the three reads run in parallel
    const [c, all, prods] = await Promise.all([category(slug), allSections(), productsByCategory(slug).catch(() => null)]);
    if (!c) throw new Error('القسم غير موجود');
    const secs = all.filter((x) => x.categoryId === c.id);
    return { c, secs, products: prods && c.id === slug ? prods : await productsByCategory(c.id) };
  }, [slug]);
  const [sec, setSec] = useState<string | null>(null);
  useEffect(() => setSec(null), [slug]);
  if (s.loading) return <div className="page"><TopBar title="" /><Spinner /></div>;
  if (s.error) return <div className="page"><TopBar title="" /><ErrorBox error={s.error} onRetry={s.reload} /></div>;
  const { c, secs, products } = s.data!;
  if (c.slug === 'p2p') return <P2pPage c={c} secs={secs} products={products} />;
  const shown = sec ? products.filter((p) => p.sectionId === sec) : products;
  return (
    <div className="page">
      <TopBar title={c.name} />
      <div className="cat-hero" style={{ background: gradient(c.colorKey ?? c.slug) }}>
        <CatBadge k={c.slug} size={54} /><div><h2>{c.name}</h2>{c.description && <p>{c.description}</p>}</div>
      </div>
      {secs.length > 0 && (
        <>
          <h3 className="sub">الأقسام الفرعية</h3>
          <div className="sec-grid">
            {secs.map((x) => (
              <Link key={x.id} to={`/section/${x.id}`} className="sec-tile">
                <Img src={x.imageUrl} alt={x.name} fallbackKey={c.slug} className="sec-img" />
                <span>{x.name}</span>
              </Link>
            ))}
          </div>
        </>
      )}
      <h3 className="sub">المنتجات</h3>
      {secs.length > 1 && (
        <div className="chips">
          <button className={!sec ? 'chip on' : 'chip'} onClick={() => setSec(null)}>الكل</button>
          {secs.filter((x) => products.some((p) => p.sectionId === x.id)).map((x) => (
            <button key={x.id} className={sec === x.id ? 'chip on' : 'chip'} onClick={() => setSec(x.id)}>{x.name}</button>
          ))}
        </div>
      )}
      {shown.length ? <Grid list={shown} catKey={c.slug} /> : <Empty icon="bag" title="لا توجد منتجات حالياً" text="ستتوفر المنتجات قريباً، تواصل مع البائع للاستفسار." />}
    </div>
  );
}

function P2pPage({ c, secs, products }: { c: Category; secs: Section[]; products: Product[] }) {
  const assets = useAsync(() => p2pAssets(), []);
  const [buy, setBuy] = useState(true);
  const [sel, setSel] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const chat = useStartChat();
  const list = assets.data ?? [];
  const a = list.find((x) => x.id === sel) ?? list[0];
  const qty = parseFloat(amount.replace(',', '.'));
  const rate = a ? (buy ? a.buyPriceDzd : a.sellPriceDzd) : 0;
  const out = a && isFinite(qty) && ((a.minAmount != null && qty < a.minAmount) || (a.maxAmount != null && qty > a.maxAmount));
  const [green] = palette('p2p');
  return (
    <div className="page">
      <TopBar title={c.name} />
      <div className="cat-hero" style={{ background: gradient('p2p') }}>
        <CatBadge k="p2p" size={54} /><div><h2>شراء وبيع العملات الرقمية</h2><p>تعامل مباشر وآمن مع فريق MED-K بالدينار الجزائري</p></div>
      </div>
      <div className="seg">
        <button className={buy ? 'on buy' : ''} onClick={() => setBuy(true)}>شراء</button>
        <button className={!buy ? 'on sell' : ''} onClick={() => setBuy(false)}>بيع</button>
      </div>
      {products.length > 0 && <><h3 className="sub">المنتجات</h3><Grid list={products} catKey="p2p" /></>}
      <h3 className="sub">العملات المدعومة وأسعار الصرف</h3>
      {assets.loading ? <Spinner /> : list.length === 0 ? (products.length ? <p className="muted small">تواصل مع البائع لمعرفة أسعار الصرف الحالية.</p> : <Empty icon="p2p" title="لا توجد عملات حالياً" />) : (
        <div className="list">
          {list.map((x) => (
            <button key={x.id} className={`card asset ${x.id === a?.id ? 'sel' : ''}`} onClick={() => setSel(x.id)}>
              <span className="asset-code" style={{ background: green }}>{x.code.slice(0, 4)}</span>
              <div className="grow"><strong>{x.name}</strong>{x.network && <div className="muted small">{x.network}</div>}
                {x.updatedAt && <div className="muted tiny">آخر تحديث {formatDateTime(x.updatedAt)}</div>}</div>
              <div className="end"><strong style={{ color: buy ? 'var(--success)' : 'var(--danger)' }}>{dzd(buy ? x.buyPriceDzd : x.sellPriceDzd)}</strong>
                <div className="muted tiny">{buy ? 'سعر الشراء' : 'سعر البيع'}</div></div>
            </button>
          ))}
        </div>
      )}
      {a && list.length > 0 && (
        <div className="card">
          <h3>حاسبة {buy ? 'الشراء' : 'البيع'} — {a.code}</h3>
          <input className="input" inputMode="decimal" placeholder={`الكمية (${a.code})`} value={amount} onChange={(e) => setAmount(e.target.value)} />
          {(a.minAmount != null || a.maxAmount != null) && <p className="muted small">الحدود: {a.minAmount ?? 0} — {a.maxAmount ?? '∞'} {a.code}</p>}
          {out && <p className="danger small">الكمية خارج الحدود المسموحة</p>}
          <div className="info-row"><span className="muted">{buy ? 'المبلغ الذي ستدفعه' : 'المبلغ الذي ستستلمه'}</span>
            <strong className="accent">{dzd(isFinite(qty) ? qty * rate : 0)}</strong></div>
        </div>
      )}
      <div className="card">
        <h3>معلومات الخدمة</h3>
        <p className="muted small pre">{'• يتم تنفيذ كل عملية عبر محادثة خاصة مع بائع معتمد.\n• لا تحوّل أي مبلغ قبل تأكيد البائع للتفاصيل داخل المحادثة.\n• الأسعار قابلة للتغير حسب السوق.'}</p>
      </div>
      <button className="btn btn-primary block" disabled={chat.busy} onClick={() => {
        const subject = `${buy ? 'شراء ' : 'بيع '}${a?.code ?? 'عملات رقمية'}${isFinite(qty) ? ` — الكمية: ${qty.toFixed(2)}` : ''}`;
        void chat.start(null, secs[0]?.id ?? null, subject, `/category/${c.slug}`);
      }}><Icon name="chat" size={19} />ابدأ العملية مع البائع</button>
    </div>
  );
}

export function SectionPage() {
  const { id = '' } = useParams();
  const s = useAsync(async () => {
    const [sec, cats, products] = await Promise.all([section(id), categories(), productsBySection(id)]);
    if (!sec) throw new Error('القسم غير موجود');
    return { sec, cat: cats.find((c) => c.id === sec.categoryId), products };
  }, [id]);
  const chat = useStartChat();
  if (s.loading) return <div className="page"><TopBar title="" /><Spinner /></div>;
  if (s.error) return <div className="page"><TopBar title="" /><ErrorBox error={s.error} onRetry={s.reload} /></div>;
  const { sec, cat, products } = s.data!;
  return (
    <div className="page">
      <TopBar title={sec.name} />
      {sec.description && <p className="muted">{sec.description}</p>}
      {products.length ? <Grid list={products} catKey={cat?.slug} /> : <Empty icon="bag" title="لا توجد منتجات في هذا القسم حالياً" />}
      <button className="btn btn-secondary block" disabled={chat.busy} onClick={() => chat.start(null, sec.id, `استفسار — ${sec.name}`, `/section/${sec.id}`)}>
        <Icon name="support" size={19} />تواصل مع البائع
      </button>
    </div>
  );
}

export function SellerStore() {
  const { id = '' } = useParams();
  const s = useAsync(async () => ({ seller: (await publicProfiles([id])).get(id), products: await sellerProducts(id) }), [id]);
  return (
    <div className="page">
      <TopBar title={s.data ? `متجر ${displayName(s.data.seller)}` : 'المتجر'} />
      {s.loading ? <Spinner /> : s.error ? <ErrorBox error={s.error} onRetry={s.reload} /> :
        s.data!.products.length ? <Grid list={s.data!.products} /> : <Empty icon="store" title="لا توجد منتجات في هذا المتجر" />}
    </div>
  );
}

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const term = params.get('q') ?? '';
  const s = useAsync(() => (term ? search(term) : Promise.resolve([] as Product[])), [term]);
  useEffect(() => { const t = setTimeout(() => { if (q.trim() !== term) setParams(q.trim() ? { q: q.trim() } : {}, { replace: true }); }, 350); return () => clearTimeout(t); }, [q]);
  const hint = useMemo(() => ['Free Fire', 'PUBG', 'Netflix', 'Spotify', 'USDT', 'Google Play'], []);
  return (
    <div className="page">
      <TopBar title="البحث" />
      <div className="search-input">
        <Icon name="search" size={20} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن لعبة، اشتراك أو خدمة…" enterKeyHint="search" />
      </div>
      {!term ? (
        <div className="chips">{hint.map((h) => <button key={h} className="chip" onClick={() => setQ(h)}>{h}</button>)}</div>
      ) : s.loading ? <Spinner /> : s.error ? <ErrorBox error={s.error} onRetry={s.reload} /> :
        s.data!.length ? <Grid list={s.data!} /> : <Empty icon="search" title="لا توجد نتائج" text={`لم نجد منتجات تطابق «${term}»`} />}
    </div>
  );
}
