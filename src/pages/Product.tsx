import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { categories, displayName, product, publicProfiles, section } from '../lib/data';
import { addToCart } from '../lib/cart';
import { dzd, usd } from '../lib/format';
import { fromPrice, inStock, isPackages, isPerUnit, maxUnits, minUnits, unitLabel, unitPrices } from '../lib/models';
import { ErrorBox, Icon, Img, Spinner, TopBar, palette, useAsync, useToast } from '../components/ui';
import { useProductActions } from './Home';
import { useStartChat } from './Catalog';

export default function ProductPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const act = useProductActions();
  const chat = useStartChat();
  const s = useAsync(async () => {
    const p = await product(id);
    const [cat, sec] = await Promise.all([categories().then((l) => l.find((c) => c.id === p.categoryId)), p.sectionId ? section(p.sectionId) : null]);
    const sellerId = p.sellerId ?? sec?.assignedStaffId ?? null;
    const seller = sellerId ? (await publicProfiles([sellerId])).get(sellerId) : undefined;
    return { p, cat, sec, sellerId, seller };
  }, [id]);
  const [img, setImg] = useState(0);
  const [pkg, setPkg] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [input, setInput] = useState('');
  const [qty, setQty] = useState(1);
  useEffect(() => { setImg(0); setPkg(null); setAmount(''); setInput(''); setQty(1); }, [id]);
  useEffect(() => { const p = s.data?.p; if (p && isPerUnit(p) && !amount) setAmount(String(minUnits(p))); }, [s.data]);

  if (s.loading) return <div className="page"><TopBar title="" /><Spinner /></div>;
  if (s.error) return <div className="page"><TopBar title="المنتج" /><ErrorBox error={s.error} onRetry={s.reload} /></div>;
  const { p, cat, sec, sellerId, seller } = s.data!;
  const key = cat?.slug ?? p.categoryId;
  const accent = palette(key)[2];
  const amt = parseInt(amount, 10);
  const prices = unitPrices(p, pkg, isPerUnit(p) ? (Number.isFinite(amt) ? amt : null) : null);
  const needInput = !!p.inputLabel?.trim() && !input.trim();
  const ok = inStock(p) && !!prices && !needInput;
  const q = isPerUnit(p) ? 1 : qty;
  const maxQ = Math.min(99, p.stock ?? 99);
  const [fu, fd] = fromPrice(p);
  const hint = !inStock(p) ? 'هذا المنتج غير متوفر حالياً'
    : isPackages(p) && pkg == null ? 'اختر الباقة أولاً'
    : isPerUnit(p) && !prices ? `أدخل كمية بين ${minUnits(p)} و ${maxUnits(p)}`
    : needInput ? `أدخل ${p.inputLabel} أولاً` : null;

  function add(go: boolean) {
    if (!ok) return;
    addToCart(p, q, pkg, isPerUnit(p) ? amt : null, input || null);
    if (go) nav('/cart'); else toast('تمت الإضافة إلى السلة');
  }

  return (
    <div className="page product-page">
      <TopBar title={p.name} actions={<Link to="/cart" className="icon-btn" aria-label="السلة"><Icon name="cart" /></Link>} />
      <div className="product-layout">
        <div className="gallery">
          <div className="gallery-main">
            <Img src={p.images[img]} alt={p.name} fallbackKey={key} />
            <button className={`fav-btn big ${act.favs.has(p.id) ? 'on' : ''}`} onClick={() => act.toggleFav(p)} aria-label="المفضلة"><Icon name="heart" /></button>
          </div>
          {p.images.length > 1 && (
            <div className="thumbs">{p.images.map((x, i) => (
              <button key={x + i} className={i === img ? 'on' : ''} onClick={() => setImg(i)}><Img src={x} alt="" fallbackKey={key} /></button>
            ))}</div>
          )}
        </div>
        <div className="product-info">
          <div className="chips">
            {cat && <Link to={`/category/${cat.slug}`} className="chip" style={{ color: accent }}>{cat.name}</Link>}
            {sec && <Link to={`/section/${sec.id}`} className="chip accent">{sec.name}</Link>}
          </div>
          <h1 className="product-title">{p.name}</h1>
          {sellerId && (
            <div className="card seller-row">
              <Icon name="store" className="accent" />
              <span className="grow muted">البائع: {displayName(seller)}</span>
              <Link to={`/store/${sellerId}`} className="link">زيارة المتجر</Link>
            </div>
          )}
          <div className="price-row">
            <div>
              {(isPackages(p) || isPerUnit(p)) && <div className="muted small">{prices ? 'السعر' : 'ابتداءً من'}</div>}
              <div className="price">{usd(prices ? prices[0] * q : fu)}</div>
              <div className="muted">{dzd(prices ? prices[1] * q : fd)}</div>
            </div>
            <span className={`pill ${inStock(p) ? 'pill-success' : 'pill-danger'}`}>
              {inStock(p) ? <><Icon name="check" size={15} /> متوفر{p.stock != null ? ` (${p.stock})` : ''}</> : 'غير متوفر'}
            </span>
          </div>

          {p.description && <><h3 className="sub">الوصف</h3><p className="muted pre">{p.description}</p></>}

          {isPackages(p) && (
            <>
              <h3 className="sub">اختر الباقة</h3>
              <div className="packages">
                {p.packages.map((k, i) => (
                  <button key={i} className={`card pkg ${pkg === i ? 'sel' : ''}`} onClick={() => setPkg(i)}>
                    <span className="radio" />
                    <span className="grow">{k.amount} {unitLabel(p)}</span>
                    <span className="end"><strong className="accent">{usd(k.priceUsd)}</strong><span className="muted small">{dzd(k.priceDzd)}</span></span>
                  </button>
                ))}
              </div>
            </>
          )}

          {isPerUnit(p) && (
            <>
              <h3 className="sub">الكمية ({unitLabel(p)})</h3>
              <input className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 9))}
                placeholder={`${minUnits(p)} — ${maxUnits(p)}`} />
              <p className="muted small">السعر: {usd(p.priceUsd)} / {dzd(p.priceDzd)} لكل {p.unitBase} {unitLabel(p)} · الحدود {minUnits(p)} — {maxUnits(p)}</p>
            </>
          )}

          {p.inputLabel?.trim() && (
            <>
              <h3 className="sub">{p.inputLabel}</h3>
              <input className="input" value={input} maxLength={100} onChange={(e) => setInput(e.target.value)} placeholder={p.inputLabel} />
            </>
          )}

          {!isPerUnit(p) && inStock(p) && (
            <div className="qty-row">
              <span className="muted">الكمية</span>
              <div className="stepper">
                <button onClick={() => setQty((x) => Math.min(maxQ, x + 1))} aria-label="زيادة"><Icon name="plus" size={18} /></button>
                <span>{qty}</span>
                <button onClick={() => setQty((x) => Math.max(1, x - 1))} aria-label="إنقاص"><Icon name="minus" size={18} /></button>
              </div>
            </div>
          )}

          <div className="buy-bar">
            <div className="buy-buttons">
              <button className="btn btn-primary grow" disabled={!ok} onClick={() => add(true)}>اطلب الآن</button>
              <button className="btn btn-secondary grow" disabled={!ok} onClick={() => add(false)}><Icon name="cart" size={19} />أضف إلى السلة</button>
            </div>
            {hint && <p className="warn small">{hint}</p>}
            <button className="btn btn-outline block" disabled={chat.busy} onClick={() => chat.start(p.id, p.sectionId ?? null, `استفسار — ${p.name}`, `/product/${p.id}`)}>
              <Icon name="support" size={19} />تواصل مع البائع
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
