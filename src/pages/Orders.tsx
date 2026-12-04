import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  claimPayment, conversationForOrder, displayName, order as getOrder, paymentMethods, prepareChatFile, publicProfiles, sendMessage, updateStatus,
  visibleOrders,
} from '../lib/data';
import { useAuth } from '../lib/auth';
import { dzd, formatDateTime, friendly, usd } from '../lib/format';
import { PAYMENT_TYPES, STATUS_LABEL, type Order, type OrderStatus, type PaymentMethod } from '../lib/models';
import { AssignSeller } from './Workspace';
import { Empty, ErrorBox, Icon, Img, Row, Spinner, TopBar, useAsync, useToast } from '../components/ui';

const STATUS_COLOR: Record<OrderStatus, string> = { open: 'var(--warning)', paid: 'var(--info)', delivered: 'var(--success)', closed: 'var(--muted)' };
export const StatusPill = ({ s }: { s: OrderStatus }) => <span className="pill" style={{ color: STATUS_COLOR[s], borderColor: STATUS_COLOR[s] }}>{STATUS_LABEL[s]}</span>;

export function OrdersPage() {
  const { profile } = useAuth();
  const s = useAsync(() => visibleOrders(profile!), [profile!.id]);
  const [filter, setFilter] = useState<OrderStatus | null>(null);
  const list = (s.data ?? []).filter((o) => !filter || o.status === filter);
  const team = profile!.role !== 'customer';
  return (
    <div className="page">
      <TopBar title={team ? 'الطلبات' : 'طلباتي'} />
      <div className="chips">
        <button className={!filter ? 'chip on' : 'chip'} onClick={() => setFilter(null)}>الكل</button>
        {(Object.keys(STATUS_LABEL) as OrderStatus[]).map((k) => <button key={k} className={filter === k ? 'chip on' : 'chip'} onClick={() => setFilter(k)}>{STATUS_LABEL[k]}</button>)}
      </div>
      {s.loading ? <Spinner /> : s.error ? <ErrorBox error={s.error} onRetry={s.reload} /> : !list.length ? (
        <Empty icon="receipt" title="لا توجد طلبات بعد" text="ابدأ التسوق وأتمم طلبك الأول" action={<Link to="/" className="btn btn-primary">تصفح الخدمات</Link>} />
      ) : (
        <div className="list">
          {list.map((o) => (
            <Link key={o.id} to={`/order/${o.id}`} className="card order-row">
              <div className="order-top"><strong>{o.reference}</strong><StatusPill s={o.status} /></div>
              <div className="muted small ellipsis">{o.items.map((i) => `${i.productName}${i.amount != null ? ` (${i.amount} ${i.unit ?? ''})` : ''} ×${i.quantity}`).join('، ')}</div>
              <div className="order-top"><span className="muted tiny">{formatDateTime(o.createdAt)}</span><span className="accent bold">{usd(o.totalUsd)} • {dzd(o.totalDzd)}</span></div>
              {o.status === 'open' && !o.paymentClaim && !team && <span className="warn tiny">بانتظار الدفع</span>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function OrderPage() {
  const { id = '' } = useParams();
  const { profile } = useAuth();
  const me = profile!;
  const nav = useNavigate();
  const toast = useToast();
  const s = useAsync(async () => {
    const o = await getOrder(id);
    const [conv, methods, people] = await Promise.all([
      conversationForOrder(o, me.id, me.role).catch(() => null),
      paymentMethods(o).catch(() => [] as PaymentMethod[]),
      publicProfiles([o.staffId, o.customerId].filter(Boolean) as string[]),
    ]);
    return { o, conv, methods, seller: o.staffId ? people.get(o.staffId) : undefined, customer: people.get(o.customerId) };
  }, [id]);
  const [busy, setBusy] = useState(false);

  if (s.loading) return <div className="page"><TopBar title="تفاصيل الطلب" /><Spinner /></div>;
  if (s.error) return <div className="page"><TopBar title="تفاصيل الطلب" /><ErrorBox error={s.error} onRetry={s.reload} /></div>;
  const { o, conv, methods, seller, customer } = s.data!;
  const team = me.role !== 'customer';
  const canUpdate = me.role === 'owner' || (me.role === 'staff' && me.perms.updateOrders && o.staffId === me.id);

  async function setStatus(st: OrderStatus) {
    setBusy(true);
    try { await updateStatus(o, st); toast(`تم تحديث الحالة إلى: ${STATUS_LABEL[st]}`); s.reload(true); } catch (e) { toast(friendly(e)); } finally { setBusy(false); }
  }

  return (
    <div className="page narrow">
      <TopBar title="تفاصيل الطلب" />
      <div className="card">
        <div className="order-top"><div><div className="muted small">رقم الطلب</div><strong className="ref">{o.reference}</strong></div><StatusPill s={o.status} /></div>
        <Row label="تاريخ الإنشاء" value={formatDateTime(o.createdAt)} />
        <Row label="حالة الدفع" value={o.status === 'open' ? 'بانتظار الدفع' : `مدفوع${o.paidAt ? ' • ' + formatDateTime(o.paidAt) : ''}`} />
        <Row label="حالة التسليم" value={o.status === 'delivered' || o.status === 'closed' ? `تم التسليم${o.deliveredAt ? ' • ' + formatDateTime(o.deliveredAt) : ''}` : 'لم يتم بعد'} />
        <Row label="البائع المسؤول" value={o.staffId ? displayName(seller) : 'لم يُسند بعد'} />
        {team && <Row label="العميل" value={displayName(customer)} />}
        {o.note && <Row label="ملاحظة" value={o.note} />}
      </div>

      <h3 className="sub">المنتجات</h3>
      <div className="card">
        {o.items.map((it, i) => (
          <div key={i} className="order-item">
            <Img src={it.imageUrl} alt={it.productName} className="thumb" />
            <div className="grow">
              {it.productId ? <Link to={`/product/${it.productId}`} className="bold">{it.productName}</Link> : <span className="bold">{it.productName}</span>}
              {it.amount != null && <div className="muted small">{it.amount} {it.unit ?? ''}</div>}
              {it.input && <div className="small">معلومة العميل: {it.input}</div>}
              <div className="muted small">الكمية: {it.quantity} × {usd(it.unitPriceUsd)}</div>
            </div>
          </div>
        ))}
        <div className="info-row total"><strong>الإجمالي</strong><span><strong className="accent">{usd(o.totalUsd)}</strong> <span className="muted">• {dzd(o.totalDzd)}</span></span></div>
      </div>

      <PaymentCard o={o} team={team} conv={conv} methods={methods} onChanged={() => s.reload(true)} />

      {conv && <button className="btn btn-primary block" onClick={() => nav(`/chat/${conv}`)}><Icon name="chat" size={19} />فتح المحادثة</button>}

      {me.role === 'owner' && <AssignSeller orderId={o.id} current={o.staffId} onDone={() => s.reload(true)} />}

      {canUpdate && (
        <>
          <h3 className="sub">تحديث الحالة</h3>
          <div className="status-btns">
            {(Object.keys(STATUS_LABEL) as OrderStatus[]).filter((k) => k !== o.status).map((k) => (
              <button key={k} className="btn btn-secondary" style={{ color: STATUS_COLOR[k] }} disabled={busy} onClick={() => setStatus(k)}>{STATUS_LABEL[k]}</button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function PaymentCard({ o, team, conv, methods, onChanged }: { o: Order; team: boolean; conv: string | null; methods: PaymentMethod[]; onChanged: () => void }) {
  const toast = useToast();
  const nav = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<PaymentMethod | null>(null);
  const [busy, setBusy] = useState(false);

  if (team) {
    if (!o.paymentClaim && o.commissionPct == null) return null;
    return (
      <div className="card">
        <h3>الدفع</h3>
        {o.paymentClaim && <><Row label="العميل أعلن الدفع عبر" value={o.paymentClaim.method} color="var(--warning)" />
          {o.paymentClaim.at && <Row label="بتاريخ" value={formatDateTime(o.paymentClaim.at)} />}
          {o.status === 'open' && <p className="muted small">تحقّق من وصول المبلغ إلى حسابك (الوصل في المحادثة) ثم اضغط «تم الدفع».</p>}</>}
        {o.commissionPct != null && <Row label={`عمولة التطبيق (${o.commissionPct.toFixed(1)}%)`} value={`${dzd(o.totalDzd * o.commissionPct / 100)} • ${usd(o.totalUsd * o.commissionPct / 100)}`} />}
      </div>
    );
  }
  if (o.status !== 'open') return null;

  async function onFile(f: File | undefined) {
    if (!f || !chosen) return;
    setBusy(true);
    try {
      if (!conv) throw new Error('لا توجد محادثة لهذا الطلب');
      const file = await prepareChatFile(f);
      await sendMessage(conv, `💵 وصل الدفع للطلب ${o.reference} عبر ${chosen.title}`, file);
      await claimPayment(o.id, chosen.title);
      toast('تم إرسال الوصل، البائع سيتحقق ويؤكد الدفع');
      onChanged();
    } catch (e) { toast(friendly(e)); } finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  }

  return (
    <div className="card">
      <h3>طريقة الدفع</h3>
      {o.paymentClaim ? (
        <><Row label="أعلنت الدفع عبر" value={o.paymentClaim.method} color="var(--warning)" /><p className="muted small">بانتظار تأكيد البائع لوصول المبلغ.</p></>
      ) : !methods.length ? (
        <><p className="muted small">لم يُضف البائع طرق دفع بعد. تواصل معه في المحادثة لمعرفة طريقة الدفع.</p>
          {conv && <button className="btn btn-secondary btn-sm" onClick={() => nav(`/chat/${conv}`)}>فتح المحادثة</button>}</>
      ) : (
        <>
          <p className="small">حوّل {dzd(o.totalDzd)} (أو {usd(o.totalUsd)}) إلى أحد حسابات البائع، ثم أرسل صورة الوصل:</p>
          <div className="list">
            {methods.map((m, i) => (
              <div key={i} className="pay-method">
                <div className="order-top">
                  <div><strong>{m.title}</strong> <span className="muted tiny">{PAYMENT_TYPES[m.type] ?? m.type}</span></div>
                  <button className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(m.account).then(() => toast('تم النسخ'), () => undefined)}>
                    <Icon name="copy" size={16} />نسخ</button>
                </div>
                <div className="mono">{m.account}</div>
                {m.holder && <div className="muted small">باسم: {m.holder}</div>}
                {m.note && <div className="muted small">{m.note}</div>}
                <button className="btn btn-secondary btn-sm block" disabled={busy} onClick={() => { setChosen(m); fileRef.current?.click(); }}>
                  {busy && chosen === m ? 'جارٍ الإرسال…' : `أرسلت المبلغ عبر ${m.title} — رفع الوصل`}
                </button>
              </div>
            ))}
          </div>
          <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </>
      )}
    </div>
  );
}
