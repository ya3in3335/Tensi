import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { cartCount, lineKey, removeLines, setQuantity, useCart } from '../lib/cart';
import { checkout } from '../lib/data';
import { useAuth } from '../lib/auth';
import { dzd, friendly, usd } from '../lib/format';
import { Empty, Icon, Img, TopBar, useToast } from '../components/ui';

export default function CartPage() {
  const lines = useCart();
  const { profile, ensureEmailVerified } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ ref: string; orderId: string }[] | null>(null);
  const totalUsd = lines.reduce((s, l) => s + l.priceUsd * l.quantity, 0);
  const totalDzd = lines.reduce((s, l) => s + l.priceDzd * l.quantity, 0);

  async function submit() {
    if (!profile) { nav('/login?next=/cart'); return; }
    const missing = lines.find((l) => l.inputLabel && !l.input);
    if (missing) { toast(`أكمل «${missing.inputLabel}» للمنتج ${missing.name}`); nav(`/product/${missing.productId}`); return; }
    setBusy(true);
    try {
      await ensureEmailVerified();
      const r = await checkout(lines, note, lineKey);
      removeLines(r.created.map((c) => c.key));
      if (!r.created.length) throw r.lastError ?? new Error('no available products');
      if (r.failed.length) toast(`تعذر طلب: ${r.failed.join('، ')}`);
      if (r.created.length === 1) nav(`/order/${r.created[0].orderId}`);
      else setDone(r.created.map((c) => ({ ref: c.reference, orderId: c.orderId })));
      setNote('');
    } catch (e) { toast(friendly(e)); } finally { setBusy(false); }
  }

  if (done) return (
    <div className="page">
      <TopBar title="تم إرسال طلباتك" />
      <Empty icon="check" title="تم إنشاء الطلبات بنجاح" text="كل منتج أصبح طلباً مستقلاً مع محادثة خاصة مع البائع." />
      <div className="list">{done.map((d) => <Link key={d.orderId} to={`/order/${d.orderId}`} className="card row-link"><Icon name="receipt" /><span className="grow">{d.ref}</span><Icon name="chevron" /></Link>)}</div>
    </div>
  );

  return (
    <div className="page">
      <TopBar title={`السلة${lines.length ? ` (${cartCount(lines)})` : ''}`} back={false} />
      {!lines.length ? (
        <Empty icon="cart" title="سلتك فارغة" text="أضف منتجات من الأقسام لتبدأ طلبك" action={<Link to="/categories" className="btn btn-primary">تصفح الخدمات</Link>} />
      ) : (
        <div className="cart-layout">
          <div className="list">
            {lines.map((l) => {
              const k = lineKey(l); const perUnit = l.amount != null && l.packageIndex == null;
              return (
                <div key={k} className="card cart-line">
                  <Link to={`/product/${l.productId}`} className="cart-img"><Img src={l.image} alt={l.name} /></Link>
                  <div className="grow">
                    <Link to={`/product/${l.productId}`} className="cart-name">{l.name}</Link>
                    {l.amount != null && <div className="muted small">{l.amount} {l.unit ?? ''}</div>}
                    {l.input && <div className="muted small">{l.inputLabel ?? 'معلومة'}: {l.input}</div>}
                    <div className="accent bold">{usd(l.priceUsd * l.quantity)} <span className="muted small">• {dzd(l.priceDzd * l.quantity)}</span></div>
                  </div>
                  <div className="cart-ctrl">
                    <button className="icon-btn danger" onClick={() => removeLines([k])} aria-label="حذف"><Icon name="trash" size={18} /></button>
                    {!perUnit && (
                      <div className="stepper sm">
                        <button onClick={() => setQuantity(k, l.quantity + 1)} aria-label="زيادة"><Icon name="plus" size={16} /></button>
                        <span>{l.quantity}</span>
                        <button onClick={() => setQuantity(k, l.quantity - 1)} aria-label="إنقاص"><Icon name="minus" size={16} /></button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="card summary">
            <h3>ملخص الطلب</h3>
            <textarea className="input" rows={2} maxLength={500} placeholder="ملاحظة للبائع (اختياري)" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="info-row"><span className="muted">الإجمالي</span><span><strong className="accent">{usd(totalUsd)}</strong> <span className="muted">• {dzd(totalDzd)}</span></span></div>
            <p className="muted tiny">كل منتج يصبح طلباً مستقلاً مع محادثة مع البائع المسؤول عنه. الدفع يتم مباشرة للبائع بعد الطلب.</p>
            <button className="btn btn-primary block" disabled={busy} onClick={submit}>{busy ? 'جارٍ الإرسال…' : profile ? 'إتمام الطلب' : 'سجّل الدخول لإتمام الطلب'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
