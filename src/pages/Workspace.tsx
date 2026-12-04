import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import * as A from '../lib/admin';
import { categories as getCategories, publicProfiles, displayName } from '../lib/data';
import { dzd, formatDate, formatDateTime, friendly, usd } from '../lib/format';
import { PAYMENT_TYPES, type Banner, type Category, type P2pAsset, type PaymentMethod, type Perms, type PricePackage, type Pricing, type Profile, type Section } from '../lib/models';
import { Empty, ErrorBox, Icon, Img, Row, Spinner, TopBar, useAsync, useToast } from '../components/ui';

/** Seller / owner workspace — the web twin of the Android app's «مساحة العمل» and MED-K Admin. */

const num = (s: string) => { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) ? v : NaN; };
const int = (s: string) => { const v = parseInt(s, 10); return Number.isFinite(v) ? v : NaN; };

function useMe(): Profile { return useAuth().profile!; }
function useRun() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    async run(fn: () => Promise<unknown>, ok?: string) {
      setBusy(true);
      try { await fn(); if (ok) toast(ok); return true; } catch (e) { toast(friendly(e)); return false; } finally { setBusy(false); }
    },
  };
}
function Confirm({ text, onYes, children, danger = true }: { text: string; onYes: () => void; children: ReactNode; danger?: boolean }) {
  return <button className={`btn btn-sm ${danger ? 'btn-danger' : 'btn-secondary'}`} onClick={() => { if (window.confirm(text)) onYes(); }}>{children}</button>;
}
function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="field"><span className="field-label">{label}</span>{children}{hint && <span className="muted tiny">{hint}</span>}</label>;
}
function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" className="toggle-row" onClick={() => onChange(!on)}>
      <span className="grow"><span className="bold">{label}</span>{hint && <span className="muted tiny block-txt">{hint}</span>}</span>
      <span className={`switch ${on ? 'on' : ''}`}><i /></span>
    </button>
  );
}
function ImagePicker({ images, onChange, max = 8 }: { images: string[]; onChange: (l: string[]) => void; max?: number }) {
  const ref = useRef<HTMLInputElement>(null);
  const { busy, run } = useRun();
  return (
    <div className="img-picker">
      {images.map((src, i) => (
        <div key={src + i} className="img-slot">
          <Img src={src} alt="" />
          <button type="button" className="img-del" onClick={() => onChange(images.filter((_, j) => j !== i))} aria-label="إزالة"><Icon name="close" size={14} /></button>
        </div>
      ))}
      {images.length < max && (
        <button type="button" className="img-slot add" disabled={busy} onClick={() => ref.current?.click()}>
          {busy ? <span className="spinner sm" /> : <><Icon name="plus" /><span className="tiny">إضافة صورة</span></>}
        </button>
      )}
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (f) void run(async () => { const r = await A.uploadCatalogImage(f); onChange([...images, r]); });
      }} />
    </div>
  );
}

// ================================================================== dashboard
export function WorkspaceHome() {
  const me = useMe();
  const owner = me.role === 'owner';
  const s = useAsync(() => (owner || me.perms.viewStats ? A.stats(me) : Promise.resolve(null)), [me.id]);
  const tiles: [string, string, string, boolean][] = [
    ['/orders', 'receipt', 'الطلبات', true],
    ['/chats', 'chat', 'المحادثات', true],
    ['/workspace/products', 'bag', owner ? 'المنتجات' : 'منتجاتي', owner || me.perms.manageProducts],
    [`/store/${me.id}`, 'store', 'متجري', !owner],
    ['/workspace/wallet', 'receipt', owner ? 'الدفع والعمولات' : 'طرق الدفع والعمولة', true],
    ['/workspace/p2p', 'p2p', 'أسعار P2P', owner || me.perms.manageP2p],
    ['/workspace/staff', 'user', 'البائعون والصلاحيات', owner],
    ['/workspace/customers', 'user', 'العملاء', owner],
    ['/workspace/categories', 'grid', 'الأقسام الرئيسية', owner],
    ['/workspace/sections', 'grid', 'الأقسام الفرعية', owner],
    ['/workspace/banners', 'home', 'البانرات', owner],
  ];
  const d = s.data;
  return (
    <div className="page">
      <TopBar title={owner ? 'لوحة التحكم' : 'مساحة البائع'} />
      {d && (
        <div className="stats">
          <div className="stat"><span>الطلبات</span><b>{d.total}</b></div>
          <div className="stat warn-c"><span>مفتوحة</span><b>{d.open}</b></div>
          <div className="stat info-c"><span>مدفوعة</span><b>{d.paid}</b></div>
          <div className="stat ok-c"><span>مسلّمة</span><b>{d.delivered}</b></div>
          <div className="stat wide"><span>الإيرادات (المدفوعة)</span><b>{usd(d.revenueUsd)}</b><small className="muted">{dzd(d.revenueDzd)}</small></div>
          <div className="stat"><span>المحادثات</span><b>{d.conversations}</b></div>
          <div className="stat"><span>المنتجات</span><b>{d.products}</b></div>
          {owner && <><div className="stat warn-c"><span>بدون بائع</span><b>{d.unassigned}</b></div><div className="stat"><span>البائعون</span><b>{d.staff}</b></div><div className="stat"><span>العملاء</span><b>{d.customers}</b></div></>}
        </div>
      )}
      {s.loading && <Spinner />}
      <div className="tiles">
        {tiles.filter((t) => t[3]).map(([to, icon, label]) => (
          <Link key={to} to={to} className="tile"><span className="tile-ic"><Icon name={icon} /></span><span>{label}</span></Link>
        ))}
      </div>
    </div>
  );
}

// ================================================================== products
export function AdminProducts() {
  const me = useMe();
  const s = useAsync(async () => ({ list: await A.managedProducts(me), cats: await getCategories() }), [me.id]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const list = (s.data?.list ?? []).filter((p) => (!cat || p.categoryId === cat) && (!q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <div className="page">
      <TopBar title={me.role === 'owner' ? 'المنتجات' : 'منتجاتي'} actions={<Link to="/workspace/product/new" className="btn btn-primary btn-sm"><Icon name="plus" size={18} />منتج جديد</Link>} />
      <div className="search-input"><Icon name="search" size={20} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث في كل المنتجات" /></div>
      <div className="chips">
        <button className={!cat ? 'chip on' : 'chip'} onClick={() => setCat(null)}>الكل ({s.data?.list.length ?? 0})</button>
        {(s.data?.cats ?? []).map((c) => <button key={c.id} className={cat === c.id ? 'chip on' : 'chip'} onClick={() => setCat(c.id)}>{c.name}</button>)}
      </div>
      {s.loading ? <Spinner /> : s.error ? <ErrorBox error={s.error} onRetry={s.reload} /> : !list.length ? (
        <Empty icon="bag" title="لا توجد منتجات" text="أضف منتجك الأول بالضغط على «منتج جديد»" />
      ) : (
        <div className="list">
          {list.map((p) => (
            <Link key={p.id} to={`/workspace/product/${p.id}`} className="card admin-row">
              <Img src={p.images[0]} alt={p.name} className="thumb" fallbackKey={p.categoryId} />
              <div className="grow min0">
                <strong className="ellipsis">{p.name}</strong>
                <div className="muted small">{p.pricing === 'packages' ? `${p.packages.length} باقات` : p.pricing === 'perUnit' ? `لكل ${p.unitBase} ${p.unit ?? ''}` : `${usd(p.priceUsd)} • ${dzd(p.priceDzd)}`}
                  {p.stock != null && ` • المخزون ${p.stock}`}</div>
              </div>
              <span className={`pill ${p.available ? 'pill-success' : 'pill-danger'}`}>{p.available ? 'ظاهر' : 'مخفي'}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProductEditor() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const me = useMe();
  const owner = me.role === 'owner';
  const nav = useNavigate();
  const { busy, run } = useRun();
  const s = useAsync(async () => {
    const [cats, secs, allowed, sellers, p] = await Promise.all([
      A.allCategoriesAdmin(), A.allSectionsAdmin(), A.mySectionIds(me), owner ? A.staffList() : Promise.resolve([] as Profile[]),
      isNew ? Promise.resolve(null) : A.productForEdit(id!),
    ]);
    return { cats, secs, allowed, sellers, p };
  }, [id]);
  const [f, setF] = useState<A.ProductInput | null>(null);
  const [pkgs, setPkgs] = useState<{ amount: string; dzd: string; usd: string }[]>([]);
  const [txt, setTxt] = useState({ usd: '', dzd: '', stock: '', unitBase: '100', min: '', max: '' });
  useEffect(() => {
    if (!s.data || f) return;
    const p = s.data.p;
    const secs = s.data.secs.filter((x) => !s.data!.allowed || s.data!.allowed.has(x.id));
    setF(p ? { categoryId: p.categoryId, sectionId: p.sectionId ?? null, name: p.name, description: p.description ?? null, priceUsd: p.priceUsd, priceDzd: p.priceDzd,
      stock: p.stock, available: p.available, images: p.images, pricing: p.pricing, unit: p.unit ?? null, packages: p.packages, unitBase: p.unitBase,
      minAmount: p.minAmount ?? null, maxAmount: p.maxAmount ?? null, inputLabel: p.inputLabel ?? null, sellerId: p.sellerId ?? null }
      : { categoryId: secs[0]?.categoryId ?? s.data.cats[0]?.id ?? '', sectionId: owner ? null : secs[0]?.id ?? null, name: '', description: null, priceUsd: 0, priceDzd: 0,
        stock: null, available: true, images: [], pricing: 'fixed', unit: null, packages: [], unitBase: 100, minAmount: null, maxAmount: null, inputLabel: null, sellerId: owner ? null : me.id });
    if (p) {
      setPkgs(p.packages.map((k) => ({ amount: String(k.amount), dzd: String(k.priceDzd), usd: String(k.priceUsd) })));
      setTxt({ usd: String(p.priceUsd), dzd: String(p.priceDzd), stock: p.stock == null ? '' : String(p.stock), unitBase: String(p.unitBase), min: p.minAmount == null ? '' : String(p.minAmount), max: p.maxAmount == null ? '' : String(p.maxAmount) });
    } else setPkgs([{ amount: '', dzd: '', usd: '' }]);
  }, [s.data]);

  if (s.loading || (!f && !s.error)) return <div className="page"><TopBar title="المنتج" /><Spinner /></div>;
  if (s.error) return <div className="page"><TopBar title="المنتج" /><ErrorBox error={s.error} onRetry={s.reload} /></div>;
  const { cats, secs, allowed, sellers } = s.data!;
  const x = f!;
  const set = (patch: Partial<A.ProductInput>) => setF({ ...x, ...patch });
  const mySecs = secs.filter((z) => z.categoryId === x.categoryId && (!allowed || allowed.has(z.id)));
  const myCats = cats.filter((c) => !allowed || secs.some((z) => z.categoryId === c.id && allowed.has(z.id)));

  function build(): A.ProductInput | string {
    if (!x.name.trim()) return 'اكتب اسم المنتج';
    if (!owner && !x.sectionId) return 'اختر القسم الفرعي (مطلوب)';
    const stock = txt.stock.trim() === '' ? null : int(txt.stock);
    if (stock !== null && (!(stock >= 0) || stock > 1000000)) return 'المخزون غير صحيح';
    const out: A.ProductInput = { ...x, stock };
    if (x.pricing === 'packages') {
      const list: PricePackage[] = pkgs.filter((k) => k.amount || k.dzd || k.usd).map((k) => ({ amount: int(k.amount), priceDzd: num(k.dzd), priceUsd: num(k.usd) }));
      if (!list.length || list.some((k) => !(k.amount > 0) || !(k.priceDzd >= 0) || !(k.priceUsd >= 0))) return 'أكمل الباقات (الكمية والسعرين)';
      out.packages = list; out.priceUsd = Math.min(...list.map((k) => k.priceUsd)); out.priceDzd = Math.min(...list.map((k) => k.priceDzd));
    } else {
      out.priceUsd = num(txt.usd); out.priceDzd = num(txt.dzd);
      if (!(out.priceUsd >= 0) || !(out.priceDzd >= 0)) return 'أدخل السعر بالدولار والدينار';
      if (x.pricing === 'perUnit') {
        out.unitBase = int(txt.unitBase); out.minAmount = int(txt.min); out.maxAmount = int(txt.max);
        if (!(out.unitBase >= 1) || !(out.minAmount >= 1) || !(out.maxAmount! >= out.minAmount!)) return 'أكمل الكمية: لكل كم، أقل كمية وأكبر كمية';
      }
    }
    return out;
  }

  return (
    <div className="page narrow">
      <TopBar title={isNew ? 'منتج جديد' : 'تعديل المنتج'} />
      <div className="card form">
        <h3>صور المنتج</h3>
        <ImagePicker images={x.images} onChange={(images) => set({ images })} />
        <Field label="اسم المنتج"><input className="input" value={x.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="الوصف"><textarea className="input" rows={3} maxLength={2000} value={x.description ?? ''} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label="القسم الرئيسي">
          <select className="input" value={x.categoryId} onChange={(e) => set({ categoryId: e.target.value, sectionId: owner ? null : secs.find((z) => z.categoryId === e.target.value && (!allowed || allowed.has(z.id)))?.id ?? null })}>
            {myCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label={owner ? 'القسم الفرعي / اللعبة' : 'القسم الفرعي (مطلوب)'}>
          <select className="input" value={x.sectionId ?? ''} onChange={(e) => set({ sectionId: e.target.value || null })}>
            {owner && <option value="">بدون قسم فرعي</option>}
            {mySecs.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
          {!owner && !mySecs.length && <span className="warn tiny">اطلب من المالك منحك صلاحية على أقسام محددة</span>}
        </Field>
        {owner && (
          <Field label="البائع (صاحب المتجر)">
            <select className="input" value={x.sellerId ?? ''} onChange={(e) => set({ sellerId: e.target.value || null })}>
              <option value="">المتجر الرئيسي (أنت)</option>
              {sellers.filter((p) => p.role === 'staff').map((p) => <option key={p.id} value={p.id}>{p.fullName || p.email}</option>)}
            </select>
          </Field>
        )}
      </div>

      <div className="card form">
        <h3>طريقة التسعير</h3>
        <div className="seg three">
          {(['fixed', 'packages', 'perUnit'] as Pricing[]).map((k) => (
            <button key={k} type="button" className={x.pricing === k ? 'on' : ''} onClick={() => set({ pricing: k })}>{k === 'fixed' ? 'سعر واحد' : k === 'packages' ? 'باقات' : 'كمية حرة'}</button>
          ))}
        </div>
        <p className="muted tiny">{x.pricing === 'fixed' ? 'سعر واحد للمنتج، والعميل يختار عدد القطع.' : x.pricing === 'packages' ? 'مثلاً 100 / 310 / 520 جوهرة، لكل باقة سعرها.' : 'العميل يكتب الكمية بين الحدين، والسعر يُحسب تلقائياً.'}</p>
        {x.pricing !== 'fixed' && <Field label="اسم الوحدة (جوهرة، شدة، UC، كوينز…)"><input className="input" value={x.unit ?? ''} maxLength={20} onChange={(e) => set({ unit: e.target.value })} /></Field>}
        {x.pricing === 'packages' ? (
          <>
            {pkgs.map((k, i) => (
              <div key={i} className="pkg-edit">
                <input className="input" inputMode="numeric" placeholder="الكمية" value={k.amount} onChange={(e) => setPkgs(pkgs.map((z, j) => (j === i ? { ...z, amount: e.target.value } : z)))} />
                <input className="input" inputMode="decimal" placeholder="DZD" value={k.dzd} onChange={(e) => setPkgs(pkgs.map((z, j) => (j === i ? { ...z, dzd: e.target.value } : z)))} />
                <input className="input" inputMode="decimal" placeholder="USD" value={k.usd} onChange={(e) => setPkgs(pkgs.map((z, j) => (j === i ? { ...z, usd: e.target.value } : z)))} />
                <button type="button" className="icon-btn danger" onClick={() => setPkgs(pkgs.filter((_, j) => j !== i))} aria-label="حذف الباقة"><Icon name="trash" size={18} /></button>
              </div>
            ))}
            {pkgs.length < 20 && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPkgs([...pkgs, { amount: '', dzd: '', usd: '' }])}><Icon name="plus" size={16} />إضافة باقة</button>}
          </>
        ) : (
          <>
            {x.pricing === 'perUnit' && <Field label="السعر لكل كم وحدة؟ (مثلاً 100)"><input className="input" inputMode="numeric" value={txt.unitBase} onChange={(e) => setTxt({ ...txt, unitBase: e.target.value })} /></Field>}
            <div className="two">
              <Field label="السعر DZD"><input className="input" inputMode="decimal" value={txt.dzd} onChange={(e) => setTxt({ ...txt, dzd: e.target.value })} /></Field>
              <Field label="السعر USD"><input className="input" inputMode="decimal" value={txt.usd} onChange={(e) => setTxt({ ...txt, usd: e.target.value })} /></Field>
            </div>
            {x.pricing === 'perUnit' && (
              <div className="two">
                <Field label="أقل كمية"><input className="input" inputMode="numeric" value={txt.min} onChange={(e) => setTxt({ ...txt, min: e.target.value })} /></Field>
                <Field label="أكبر كمية"><input className="input" inputMode="numeric" value={txt.max} onChange={(e) => setTxt({ ...txt, max: e.target.value })} /></Field>
              </div>
            )}
          </>
        )}
        <Field label="معلومة يكتبها العميل (اختياري)" hint="مثلاً: ID اللاعب، البريد، رقم الهاتف"><input className="input" value={x.inputLabel ?? ''} maxLength={40} onChange={(e) => set({ inputLabel: e.target.value })} /></Field>
        <Field label="المخزون (اتركه فارغاً لغير محدود)"><input className="input" inputMode="numeric" value={txt.stock} onChange={(e) => setTxt({ ...txt, stock: e.target.value })} /></Field>
        <Toggle on={x.available} onChange={(available) => set({ available })} label="ظاهر للعملاء" hint="إخفاء المنتج عن العملاء عند الإيقاف" />
      </div>

      <button className="btn btn-primary block" disabled={busy} onClick={() => {
        const out = build();
        if (typeof out === 'string') { window.alert(out); return; }
        void run(() => A.saveProduct(isNew ? null : id!, out, me), 'تم حفظ المنتج').then((ok) => ok && nav('/workspace/products', { replace: true }));
      }}>{busy ? 'جارٍ الحفظ…' : 'حفظ المنتج'}</button>
      {!isNew && <Confirm text={`سيتم حذف «${x.name}» نهائياً. الطلبات السابقة تحتفظ بنسخة من الاسم والسعر.`}
        onYes={() => void run(() => A.deleteProduct(id!), 'تم الحذف').then((ok) => ok && nav('/workspace/products', { replace: true }))}><Icon name="trash" size={16} />حذف المنتج</Confirm>}
    </div>
  );
}

// ================================================================== payments & commission
function MethodsEditor({ ownerId }: { ownerId: string }) {
  const s = useAsync(() => A.methodsOf(ownerId), [ownerId]);
  const { busy, run } = useRun();
  const [list, setList] = useState<PaymentMethod[] | null>(null);
  const [edit, setEdit] = useState<{ i: number; m: PaymentMethod } | null>(null);
  useEffect(() => { if (s.data) setList(s.data); }, [s.data]);
  if (!list) return s.error ? <ErrorBox error={s.error} onRetry={s.reload} /> : <Spinner />;
  const save = (l: PaymentMethod[]) => run(() => A.saveMethods(ownerId, l), 'تم الحفظ').then((ok) => ok && setList(l));
  return (
    <div className="card form">
      <h3>طرق الدفع</h3>
      {!list.length && <p className="muted small">لا توجد طرق دفع. أضف حساب بريدي موب أو CCP أو غيره ليراه العملاء في طلباتهم.</p>}
      {list.map((m, i) => (
        <div key={i} className="pay-method">
          <div className="order-top"><strong>{m.title} <span className="muted tiny">{PAYMENT_TYPES[m.type] ?? m.type}</span></strong>
            <span><button className="link small" onClick={() => setEdit({ i, m })}>تعديل</button> · <button className="link small danger" onClick={() => save(list.filter((_, j) => j !== i))}>حذف</button></span></div>
          <div className="mono">{m.account}</div>{m.holder && <div className="muted small">باسم: {m.holder}</div>}
        </div>
      ))}
      {edit ? (
        <div className="pay-method">
          <select className="input" value={edit.m.type} onChange={(e) => setEdit({ ...edit, m: { ...edit.m, type: e.target.value } })}>
            {Object.entries(PAYMENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input className="input" placeholder="الاسم الظاهر للعميل" maxLength={40} value={edit.m.title} onChange={(e) => setEdit({ ...edit, m: { ...edit.m, title: e.target.value } })} />
          <input className="input" dir="ltr" maxLength={120} value={edit.m.account} onChange={(e) => setEdit({ ...edit, m: { ...edit.m, account: e.target.value } })}
            placeholder={{ baridimob: 'رقم RIP (20 رقماً)', ccp: 'رقم الحساب CCP + المفتاح', usdt: 'عنوان المحفظة TRC20', redotpay: 'المعرّف (ID) أو البريد', binance: 'المعرّف (ID) أو البريد' }[edit.m.type] ?? 'رقم الحساب / المعرّف'} />
          <input className="input" placeholder="اسم صاحب الحساب (اختياري)" maxLength={80} value={edit.m.holder ?? ''} onChange={(e) => setEdit({ ...edit, m: { ...edit.m, holder: e.target.value } })} />
          <input className="input" placeholder="ملاحظة للعميل (اختياري)" maxLength={200} value={edit.m.note ?? ''} onChange={(e) => setEdit({ ...edit, m: { ...edit.m, note: e.target.value } })} />
          <div className="row-btns">
            <button className="btn btn-primary btn-sm" disabled={busy || !edit.m.title.trim() || !edit.m.account.trim()} onClick={() => {
              const l = [...list]; if (edit.i < 0) l.push(edit.m); else l[edit.i] = edit.m; void save(l).then(() => setEdit(null));
            }}>حفظ</button>
            <button className="btn btn-secondary btn-sm" onClick={() => setEdit(null)}>إلغاء</button>
          </div>
        </div>
      ) : list.length < 8 && <button className="btn btn-secondary btn-sm" onClick={() => setEdit({ i: -1, m: { type: 'baridimob', title: 'بريدي موب', account: '', holder: '', note: '' } })}><Icon name="plus" size={16} />إضافة طريقة دفع</button>}
    </div>
  );
}

function SummaryCard({ sellerId, owner }: { sellerId: string; owner: boolean }) {
  const s = useAsync(async () => ({ sum: await A.commissionSummary(sellerId), pct: await A.commissionPct().catch(() => null), list: await A.settlements(sellerId) }), [sellerId]);
  const { busy, run } = useRun();
  const [pay, setPay] = useState({ dzd: '', usd: '', note: '' });
  if (s.loading) return <Spinner />;
  if (s.error) return <ErrorBox error={s.error} onRetry={s.reload} />;
  const { sum: x, pct, list } = s.data!;
  const dueD = Math.max(0, x.comDzd - x.paidDzd); const dueU = Math.max(0, x.comUsd - x.paidUsd);
  return (
    <div className="card">
      <h3>العمولة</h3>
      <Row label="طلبات مؤكدة الدفع" value={x.confirmed} />
      <Row label="المبيعات" value={`${dzd(x.salesDzd)} • ${usd(x.salesUsd)}`} />
      <Row label={`عمولة التطبيق${pct != null ? ` (الحالية ${pct}%)` : ''}`} value={`${dzd(x.comDzd)} • ${usd(x.comUsd)}`} />
      <Row label="المدفوع منها" value={`${dzd(x.paidDzd)} • ${usd(x.paidUsd)}`} color="var(--success)" />
      <Row label="المتبقي للتطبيق" value={`${dzd(dueD)} • ${usd(dueU)}`} color={dueD > 0 || dueU > 0 ? 'var(--warning)' : undefined} />
      {list.length > 0 && <><h3 className="sub">دفعات العمولة</h3>{list.map((z) => <Row key={z.id} label={formatDate(z.createdAt) + (z.note ? ` — ${z.note}` : '')} value={`${dzd(z.amountDzd)} • ${usd(z.amountUsd)}`} />)}</>}
      {owner && (
        <div className="pay-method">
          <strong>تسجيل دفعة عمولة</strong>
          <div className="two"><input className="input" inputMode="decimal" placeholder="DZD" value={pay.dzd} onChange={(e) => setPay({ ...pay, dzd: e.target.value })} />
            <input className="input" inputMode="decimal" placeholder="USD" value={pay.usd} onChange={(e) => setPay({ ...pay, usd: e.target.value })} /></div>
          <input className="input" placeholder="ملاحظة (اختياري)" maxLength={200} value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} />
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => {
            const d = num(pay.dzd || '0'); const u = num(pay.usd || '0');
            if (!(d >= 0 && u >= 0) || (d === 0 && u === 0)) return;
            void run(() => A.addSettlement(sellerId, d, u, pay.note), 'تم التسجيل').then((ok) => { if (ok) { setPay({ dzd: '', usd: '', note: '' }); s.reload(true); } });
          }}>تسجيل</button>
        </div>
      )}
    </div>
  );
}

export function Wallet() {
  const me = useMe();
  if (me.role !== 'owner') return (
    <div className="page narrow"><TopBar title="طرق الدفع والعمولة" /><MethodsEditor ownerId={me.id} /><SummaryCard sellerId={me.id} owner={false} /></div>
  );
  return <OwnerPayments />;
}
function OwnerPayments() {
  const s = useAsync(async () => ({ pct: await A.commissionPct(), sellers: (await A.staffList()).filter((p) => p.role === 'staff') }), []);
  const { busy, run } = useRun();
  const [pct, setPct] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { if (s.data) setPct(String(s.data.pct)); }, [s.data]);
  return (
    <div className="page narrow">
      <TopBar title="الدفع والعمولات" />
      <div className="card form">
        <h3>نسبة عمولة التطبيق</h3>
        <p className="muted tiny">تُختم على الطلب عند تأكيد الدفع (0 — 50%).</p>
        <div className="inline-form"><input className="input" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} />
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void run(() => A.saveCommissionPct(num(pct)), 'تم الحفظ')}>حفظ</button></div>
      </div>
      <h3 className="sub">طرق دفع المتجر الرئيسي (طلبات بدون بائع)</h3>
      <MethodsEditor ownerId="store" />
      <h3 className="sub">البائعون</h3>
      {s.loading ? <Spinner /> : (s.data?.sellers ?? []).map((p) => (
        <div key={p.id} className="list">
          <button className="card row-link" onClick={() => setOpen(open === p.id ? null : p.id)}><Icon name="user" /><span className="grow">{p.fullName || p.email}</span><Icon name="chevron" /></button>
          {open === p.id && <SummaryCard sellerId={p.id} owner />}
        </div>
      ))}
    </div>
  );
}

// ================================================================== P2P
export function AdminP2p() {
  const s = useAsync(() => A.allP2p(), []);
  const { busy, run } = useRun();
  const [e, setE] = useState<{ id: string | null; code: string; name: string; network: string; buy: string; sell: string; min: string; max: string; active: boolean } | null>(null);
  const open = (a?: P2pAsset) => setE(a ? { id: a.id, code: a.code, name: a.name, network: a.network ?? '', buy: String(a.buyPriceDzd), sell: String(a.sellPriceDzd), min: a.minAmount == null ? '' : String(a.minAmount), max: a.maxAmount == null ? '' : String(a.maxAmount), active: a.active }
    : { id: null, code: 'USDT', name: 'Tether', network: 'TRC20', buy: '', sell: '', min: '', max: '', active: true });
  return (
    <div className="page narrow">
      <TopBar title="أسعار العملات P2P" actions={<button className="btn btn-primary btn-sm" onClick={() => open()}><Icon name="plus" size={16} />إضافة</button>} />
      {e && (
        <div className="card form">
          <div className="two"><Field label="الرمز"><input className="input" dir="ltr" value={e.code} maxLength={12} onChange={(v) => setE({ ...e, code: v.target.value })} /></Field>
            <Field label="الاسم"><input className="input" value={e.name} maxLength={60} onChange={(v) => setE({ ...e, name: v.target.value })} /></Field></div>
          <Field label="الشبكة (TRC20, BEP20…)"><input className="input" dir="ltr" value={e.network} maxLength={30} onChange={(v) => setE({ ...e, network: v.target.value })} /></Field>
          <div className="two"><Field label="سعر الشراء DZD"><input className="input" inputMode="decimal" value={e.buy} onChange={(v) => setE({ ...e, buy: v.target.value })} /></Field>
            <Field label="سعر البيع DZD"><input className="input" inputMode="decimal" value={e.sell} onChange={(v) => setE({ ...e, sell: v.target.value })} /></Field></div>
          <div className="two"><Field label="الحد الأدنى"><input className="input" inputMode="decimal" value={e.min} onChange={(v) => setE({ ...e, min: v.target.value })} /></Field>
            <Field label="الحد الأقصى"><input className="input" inputMode="decimal" value={e.max} onChange={(v) => setE({ ...e, max: v.target.value })} /></Field></div>
          <Toggle on={e.active} onChange={(active) => setE({ ...e, active })} label="ظاهرة للعملاء" />
          <div className="row-btns">
            <button className="btn btn-primary btn-sm" disabled={busy || !e.code.trim() || !e.name.trim() || !(num(e.buy) >= 0) || !(num(e.sell) >= 0)} onClick={() => void run(() => A.saveP2p(e.id, {
              code: e.code, name: e.name, network: e.network, buyPriceDzd: num(e.buy), sellPriceDzd: num(e.sell),
              minAmount: e.min ? num(e.min) : null, maxAmount: e.max ? num(e.max) : null, active: e.active,
            }), 'تم الحفظ').then((ok) => { if (ok) { setE(null); s.reload(true); } })}>حفظ</button>
            <button className="btn btn-secondary btn-sm" onClick={() => setE(null)}>إلغاء</button>
            {e.id && <Confirm text={`حذف ${e.code}؟`} onYes={() => void run(() => A.deleteP2p(e.id!), 'تم الحذف').then(() => { setE(null); s.reload(true); })}>حذف</Confirm>}
          </div>
        </div>
      )}
      {s.loading ? <Spinner /> : !s.data?.length ? <Empty icon="p2p" title="لا توجد عملات" text="أضف USDT أو أي عملة تدعمها مع أسعار الشراء والبيع" /> : (
        <div className="list">{s.data.map((a) => (
          <button key={a.id} className="card admin-row" onClick={() => open(a)}>
            <span className="asset-code" style={{ background: 'var(--success)' }}>{a.code.slice(0, 4)}</span>
            <div className="grow"><strong>{a.name}</strong> <span className="muted tiny">{a.network}</span>
              <div className="small"><span className="ok">شراء {dzd(a.buyPriceDzd)}</span> · <span className="danger">بيع {dzd(a.sellPriceDzd)}</span></div>
              {a.updatedAt && <div className="muted tiny">آخر تحديث {formatDateTime(a.updatedAt)}</div>}</div>
            {!a.active && <span className="pill pill-danger">مخفية</span>}
          </button>
        ))}</div>
      )}
    </div>
  );
}

// ================================================================== staff & invites (owner)
function PermsEditor({ perms, onChange }: { perms: Perms; onChange: (p: Perms) => void }) {
  return <>{A.PERM_LABELS.map(([k, label, hint]) => <Toggle key={k} on={perms[k]} onChange={(v) => onChange({ ...perms, [k]: v })} label={label} hint={hint} />)}</>;
}
function SectionsPicker({ cats, secs, value, onChange }: { cats: Category[]; secs: Section[]; value: string[]; onChange: (v: string[]) => void }) {
  const has = new Set(value);
  return (
    <div className="sections-pick">
      {cats.map((c) => {
        const mine = secs.filter((z) => z.categoryId === c.id);
        if (!mine.length) return null;
        const all = mine.every((z) => has.has(z.id));
        return (
          <div key={c.id}>
            <button type="button" className={`chip ${all ? 'on' : ''}`} onClick={() => onChange(all ? value.filter((v) => !mine.some((z) => z.id === v)) : [...new Set([...value, ...mine.map((z) => z.id)])])}>{c.name} (الكل)</button>
            <div className="chips wrap">{mine.map((z) => (
              <button type="button" key={z.id} className={`chip ${has.has(z.id) ? 'on' : ''}`} onClick={() => onChange(has.has(z.id) ? value.filter((v) => v !== z.id) : [...value, z.id])}>{z.name}</button>
            ))}</div>
          </div>
        );
      })}
    </div>
  );
}

export function AdminStaff() {
  const s = useAsync(async () => ({ staff: await A.staffList(), invites: await A.invites(), cats: await A.allCategoriesAdmin(), secs: await A.allSectionsAdmin() }), []);
  const { busy, run } = useRun();
  const [inv, setInv] = useState<{ email: string; name: string; perms: Perms; sections: string[] } | null>(null);
  return (
    <div className="page narrow">
      <TopBar title="البائعون والصلاحيات" actions={<button className="btn btn-primary btn-sm" onClick={() => setInv({ email: '', name: '', perms: { ...A.DEFAULT_PERMS }, sections: [] })}><Icon name="plus" size={16} />دعوة بائع</button>} />
      {inv && s.data && (
        <div className="card form">
          <h3>دعوة بائع موثوق</h3>
          <p className="muted small">أدخل بريد البائع. عندما يسجّل الدخول بهذا البريد (Google أو كلمة مرور مع تأكيد البريد) يصبح بائعاً بالصلاحيات والأقسام التي تحددها هنا فقط.</p>
          <input className="input" type="email" dir="ltr" placeholder="البريد الإلكتروني" value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} />
          <input className="input" placeholder="الاسم (اختياري)" maxLength={80} value={inv.name} onChange={(e) => setInv({ ...inv, name: e.target.value })} />
          <h3 className="sub">الصلاحيات</h3><PermsEditor perms={inv.perms} onChange={(perms) => setInv({ ...inv, perms })} />
          <h3 className="sub">الأقسام والألعاب المسموحة</h3><SectionsPicker cats={s.data.cats} secs={s.data.secs} value={inv.sections} onChange={(sections) => setInv({ ...inv, sections })} />
          <div className="row-btns">
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void run(() => A.invite(inv.email, inv.name, inv.perms, inv.sections), 'تمت الدعوة. عند تسجيله بهذا البريد يصبح بائعاً تلقائياً')
              .then((ok) => { if (ok) { setInv(null); s.reload(true); } })}>دعوة</button>
            <button className="btn btn-secondary btn-sm" onClick={() => setInv(null)}>إلغاء</button>
          </div>
        </div>
      )}
      {s.loading ? <Spinner /> : s.error ? <ErrorBox error={s.error} onRetry={s.reload} /> : (
        <>
          <div className="list">{s.data!.staff.map((p) => (
            <Link key={p.id} to={`/workspace/staff/${p.id}`} className="card admin-row">
              <span className="avatar">{(p.fullName || p.email || '؟').slice(0, 1)}</span>
              <div className="grow min0"><strong className="ellipsis">{p.fullName || p.email}</strong><div className="muted tiny ellipsis" dir="ltr">{p.email}</div></div>
              <span className={`pill ${p.active ? 'accent' : 'pill-danger'}`}>{!p.active ? 'موقوف' : p.role === 'owner' ? 'المالك' : 'بائع'}</span>
            </Link>
          ))}</div>
          {s.data!.invites.filter((i) => !i.acceptedBy).length > 0 && <h3 className="sub">دعوات بانتظار التسجيل</h3>}
          <div className="list">{s.data!.invites.filter((i) => !i.acceptedBy).map((i) => (
            <div key={i.email} className="card admin-row">
              <Icon name="send" className="accent" />
              <div className="grow min0"><strong className="ellipsis" dir="ltr">{i.email}</strong><div className="muted tiny">{i.name ?? ''} {i.sections.length} قسم</div></div>
              <Confirm text="حذف الدعوة؟" onYes={() => void run(() => A.deleteInvite(i.email), 'تم حذف الدعوة').then(() => s.reload(true))}>حذف</Confirm>
            </div>
          ))}</div>
        </>
      )}
    </div>
  );
}

export function StaffDetail() {
  const { id = '' } = useParams();
  const s = useAsync(async () => ({ p: await A.userProfile(id), cats: await A.allCategoriesAdmin(), secs: await A.allSectionsAdmin() }), [id]);
  const { busy, run } = useRun();
  const nav = useNavigate();
  const [perms, setPerms] = useState<Perms | null>(null);
  const [sections, setSections] = useState<string[]>([]);
  useEffect(() => { if (s.data) { setPerms(s.data.p.perms); setSections(s.data.p.sections); } }, [s.data]);
  if (s.loading || !perms) return <div className="page"><TopBar title="البائع" />{s.error ? <ErrorBox error={s.error} /> : <Spinner />}</div>;
  const p = s.data!.p;
  return (
    <div className="page narrow">
      <TopBar title={p.fullName || p.email || 'البائع'} />
      <div className="card"><Row label="البريد الإلكتروني" value={<span dir="ltr">{p.email}</span>} /><Row label="الحالة" value={p.active ? 'نشط' : 'موقوف'} color={p.active ? 'var(--success)' : 'var(--danger)'} /></div>
      {p.role === 'owner' ? <div className="card note"><Icon name="info" /><span className="small">لا يمكن تعديل حساب المالك.</span></div> : (
        <>
          <div className="card form"><h3>صلاحيات البائع</h3><PermsEditor perms={perms} onChange={setPerms} /></div>
          <div className="card form"><h3>الأقسام والألعاب المسموحة</h3><SectionsPicker cats={s.data!.cats} secs={s.data!.secs} value={sections} onChange={setSections} /></div>
          <button className="btn btn-primary block" disabled={busy} onClick={() => void run(() => A.setPermissions(p.id, perms, sections), 'تم حفظ الصلاحيات')}>حفظ الصلاحيات</button>
          <Link to={`/store/${p.id}`} className="btn btn-secondary block"><Icon name="store" size={18} />متجر البائع</Link>
          <SummaryCard sellerId={p.id} owner />
          <div className="row-btns wrap">
            {p.email && <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void run(() => A.sendReset(p.email!), `تم إرسال الرابط إلى ${p.email}`)}>إرسال رابط تغيير كلمة المرور</button>}
            <Confirm danger={p.active} text={p.active ? 'إيقاف البائع؟ سيُمنع فوراً من قراءة أو كتابة أي بيانات.' : 'تفعيل البائع؟ سيتمكن من تسجيل الدخول مجدداً.'}
              onYes={() => void run(() => A.setUserActive(p.id, !p.active), 'تم التحديث').then(() => s.reload(true))}>{p.active ? 'إيقاف الحساب' : 'تفعيل الحساب'}</Confirm>
            <Confirm text={`سيفقد ${p.fullName || p.email} كل صلاحيات البائع. الطلبات المسندة إليه تبقى في السجل.`}
              onYes={() => void run(() => A.setRole(p.id, 'customer'), 'تم التحويل إلى عميل').then((ok) => ok && nav('/workspace/staff', { replace: true }))}>إزالة صفة البائع</Confirm>
          </div>
        </>
      )}
    </div>
  );
}

export function AdminCustomers() {
  const s = useAsync(() => A.customers(), []);
  const { run } = useRun();
  const [q, setQ] = useState('');
  const list = (s.data ?? []).filter((p) => !q.trim() || `${p.fullName} ${p.email}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="page narrow">
      <TopBar title={`العملاء${s.data ? ` (${s.data.length})` : ''}`} />
      <div className="search-input"><Icon name="search" size={20} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم أو البريد" /></div>
      {s.loading ? <Spinner /> : s.error ? <ErrorBox error={s.error} onRetry={s.reload} /> : (
        <div className="list">{list.map((p) => (
          <div key={p.id} className="card admin-row">
            <span className="avatar">{(p.fullName || p.email || '؟').slice(0, 1)}</span>
            <div className="grow min0"><strong className="ellipsis">{p.fullName || 'مستخدم'}</strong><div className="muted tiny ellipsis" dir="ltr">{p.email}</div></div>
            <Confirm danger={p.active} text={p.active ? `إيقاف حساب ${p.fullName || p.email}؟` : 'تفعيل الحساب؟'} onYes={() => void run(() => A.setUserActive(p.id, !p.active), 'تم التحديث').then(() => s.reload(true))}>{p.active ? 'إيقاف' : 'تفعيل'}</Confirm>
            <Confirm danger={false} text={`تحويل ${p.fullName || p.email} إلى بائع؟ حدّد صلاحياته بعد ذلك.`} onYes={() => void run(() => A.setRole(p.id, 'staff'), 'تم').then(() => s.reload(true))}>بائع</Confirm>
          </div>
        ))}</div>
      )}
    </div>
  );
}

// ================================================================== categories / sections / banners (owner)
export function AdminCategories() {
  const s = useAsync(() => A.allCategoriesAdmin(), []);
  const { busy, run } = useRun();
  const [e, setE] = useState<Category | null>(null);
  return (
    <div className="page narrow">
      <TopBar title="الأقسام الرئيسية" />
      <p className="muted small">الأقسام الخمسة الرئيسية مرتبطة بشاشات مخصصة. يمكنك تعديل الاسم والوصف والترتيب والإظهار.</p>
      {s.loading ? <Spinner /> : (s.data ?? []).map((c) => e?.id === c.id ? (
        <div key={c.id} className="card form">
          <Field label="الاسم"><input className="input" value={e.name} maxLength={80} onChange={(v) => setE({ ...e, name: v.target.value })} /></Field>
          <Field label="الوصف"><input className="input" value={e.description ?? ''} maxLength={300} onChange={(v) => setE({ ...e, description: v.target.value })} /></Field>
          <Field label="الترتيب"><input className="input" inputMode="numeric" value={e.sortOrder} onChange={(v) => setE({ ...e, sortOrder: int(v.target.value) || 0 })} /></Field>
          <Toggle on={e.active} onChange={(active) => setE({ ...e, active })} label="ظاهر" />
          <div className="row-btns"><button className="btn btn-primary btn-sm" disabled={busy || !e.name.trim()} onClick={() => void run(() => A.updateCategory(e.id, e), 'تم الحفظ').then((ok) => { if (ok) { setE(null); s.reload(true); void getCategories(true); } })}>حفظ</button>
            <button className="btn btn-secondary btn-sm" onClick={() => setE(null)}>إلغاء</button></div>
        </div>
      ) : (
        <button key={c.id} className="card admin-row" onClick={() => setE(c)}>
          <div className="grow"><strong>{c.name}</strong><div className="muted small">{c.description}</div></div>
          {!c.active && <span className="pill pill-danger">مخفي</span>}<Icon name="chevron" />
        </button>
      ))}
    </div>
  );
}

export function AdminSections() {
  const s = useAsync(async () => ({ cats: await A.allCategoriesAdmin(), secs: await A.allSectionsAdmin(), staff: (await A.staffList()).filter((p) => p.active) }), []);
  const { busy, run } = useRun();
  const [e, setE] = useState<(A.SectionInput & { id: string | null }) | null>(null);
  const [cat, setCat] = useState<string | null>(null);
  const editor = e && s.data && (
    <div className="card form">
      <h3>{e.id ? 'تعديل القسم الفرعي' : 'قسم فرعي جديد'}</h3>
      <ImagePicker images={e.imageUrl ? [e.imageUrl] : []} max={1} onChange={(l) => setE({ ...e, imageUrl: l[0] ?? null })} />
      <Field label="القسم الرئيسي"><select className="input" value={e.categoryId} onChange={(v) => setE({ ...e, categoryId: v.target.value })}>{s.data.cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label="الاسم (مثال: Free Fire)"><input className="input" value={e.name} maxLength={80} onChange={(v) => setE({ ...e, name: v.target.value })} /></Field>
      <Field label="الوصف"><input className="input" value={e.description ?? ''} maxLength={300} onChange={(v) => setE({ ...e, description: v.target.value })} /></Field>
      <Field label="البائع المسؤول"><select className="input" value={e.assignedStaffId ?? ''} onChange={(v) => setE({ ...e, assignedStaffId: v.target.value || null })}>
        <option value="">بدون</option>{s.data.staff.map((p) => <option key={p.id} value={p.id}>{p.fullName || p.email}</option>)}</select></Field>
      <Field label="الترتيب"><input className="input" inputMode="numeric" value={e.sortOrder} onChange={(v) => setE({ ...e, sortOrder: int(v.target.value) || 0 })} /></Field>
      <Toggle on={e.active} onChange={(active) => setE({ ...e, active })} label="ظاهر" />
      <div className="row-btns">
        <button className="btn btn-primary btn-sm" disabled={busy || !e.name.trim()} onClick={() => void run(() => A.saveSection(e.id, e), 'تم الحفظ').then((ok) => { if (ok) { setE(null); s.reload(true); } })}>حفظ</button>
        <button className="btn btn-secondary btn-sm" onClick={() => setE(null)}>إلغاء</button>
        {e.id && <Confirm text={`حذف ${e.name}؟ ستبقى المنتجات لكن بدون قسم فرعي.`} onYes={() => void run(() => A.deleteSection(e.id!), 'تم الحذف').then(() => { setE(null); s.reload(true); })}>حذف</Confirm>}
      </div>
    </div>
  );
  return (
    <div className="page narrow">
      <TopBar title="الأقسام الفرعية" actions={<button className="btn btn-primary btn-sm" onClick={() => setE({ id: null, categoryId: cat ?? s.data?.cats[0]?.id ?? 'gaming', name: '', description: null, imageUrl: null, assignedStaffId: null, sortOrder: (s.data?.secs.length ?? 0) + 1, active: true })}><Icon name="plus" size={16} />جديد</button>} />
      {editor}
      <div className="chips"><button className={!cat ? 'chip on' : 'chip'} onClick={() => setCat(null)}>الكل</button>{(s.data?.cats ?? []).map((c) => <button key={c.id} className={cat === c.id ? 'chip on' : 'chip'} onClick={() => setCat(c.id)}>{c.name}</button>)}</div>
      {s.loading ? <Spinner /> : <SectionsList data={s.data!} cat={cat} onEdit={(z) => setE({ id: z.id, categoryId: z.categoryId, name: z.name, description: z.description ?? null, imageUrl: z.imageUrl ?? null, assignedStaffId: z.assignedStaffId ?? null, sortOrder: z.sortOrder, active: z.active })} />}
    </div>
  );
}
function SectionsList({ data, cat, onEdit }: { data: { cats: Category[]; secs: Section[]; staff: Profile[] }; cat: string | null; onEdit: (s: Section) => void }) {
  const names = useMemo(() => new Map(data.staff.map((p) => [p.id, p.fullName || p.email || ''])), [data.staff]);
  return (
    <div className="list">{data.secs.filter((z) => !cat || z.categoryId === cat).map((z) => (
      <button key={z.id} className="card admin-row" onClick={() => onEdit(z)}>
        <Img src={z.imageUrl} alt={z.name} className="thumb" fallbackKey={z.categoryId} />
        <div className="grow min0"><strong>{z.name}</strong><div className="muted tiny">{data.cats.find((c) => c.id === z.categoryId)?.name} · {z.assignedStaffId ? `البائع: ${names.get(z.assignedStaffId) ?? '—'}` : 'بدون بائع'}</div></div>
        {!z.active && <span className="pill pill-danger">مخفي</span>}
      </button>
    ))}</div>
  );
}

export function AdminBanners() {
  const s = useAsync(async () => ({ list: await A.allBanners(), cats: await A.allCategoriesAdmin() }), []);
  const { busy, run } = useRun();
  const [e, setE] = useState<(Omit<Banner, 'id'> & { id: string | null }) | null>(null);
  return (
    <div className="page narrow">
      <TopBar title="البانرات الإعلانية" actions={<button className="btn btn-primary btn-sm" onClick={() => setE({ id: null, title: '', subtitle: null, imageUrl: null, categorySlug: null, sortOrder: (s.data?.list.length ?? 0) + 1, active: true })}><Icon name="plus" size={16} />بانر جديد</button>} />
      {e && s.data && (
        <div className="card form">
          <h3>{e.id ? 'تعديل البانر' : 'بانر جديد'}</h3>
          <ImagePicker images={e.imageUrl ? [e.imageUrl] : []} max={1} onChange={(l) => setE({ ...e, imageUrl: l[0] ?? null })} />
          <Field label="العنوان"><input className="input" value={e.title} maxLength={80} onChange={(v) => setE({ ...e, title: v.target.value })} /></Field>
          <Field label="النص الفرعي"><input className="input" value={e.subtitle ?? ''} maxLength={160} onChange={(v) => setE({ ...e, subtitle: v.target.value })} /></Field>
          <Field label="يفتح القسم"><select className="input" value={e.categorySlug ?? ''} onChange={(v) => setE({ ...e, categorySlug: v.target.value || null })}><option value="">بدون</option>{s.data.cats.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}</select></Field>
          <Field label="الترتيب"><input className="input" inputMode="numeric" value={e.sortOrder} onChange={(v) => setE({ ...e, sortOrder: int(v.target.value) || 0 })} /></Field>
          <Toggle on={e.active} onChange={(active) => setE({ ...e, active })} label="ظاهر" />
          <div className="row-btns">
            <button className="btn btn-primary btn-sm" disabled={busy || !e.title.trim()} onClick={() => void run(() => A.saveBanner(e.id, e), 'تم الحفظ').then((ok) => { if (ok) { setE(null); s.reload(true); } })}>حفظ</button>
            <button className="btn btn-secondary btn-sm" onClick={() => setE(null)}>إلغاء</button>
            {e.id && <Confirm text="حذف البانر؟" onYes={() => void run(() => A.deleteBanner(e.id!), 'تم الحذف').then(() => { setE(null); s.reload(true); })}>حذف</Confirm>}
          </div>
        </div>
      )}
      {s.loading ? <Spinner /> : !s.data?.list.length ? <Empty icon="home" title="لا توجد بانرات" /> : (
        <div className="list">{s.data.list.map((b) => (
          <button key={b.id} className="card admin-row" onClick={() => setE({ ...b })}>
            <Img src={b.imageUrl} alt={b.title} className="thumb" fallbackKey={b.categorySlug} />
            <div className="grow"><strong>{b.title}</strong><div className="muted small">{b.subtitle}</div></div>
            {!b.active && <span className="pill pill-danger">مخفي</span>}
          </button>
        ))}</div>
      )}
    </div>
  );
}

/** Owner: assign an order (and its chat) to a seller. */
export function AssignSeller({ orderId, current, onDone }: { orderId: string; current: string | null | undefined; onDone: () => void }) {
  const s = useAsync(() => A.staffList(), []);
  const { busy, run } = useRun();
  const [names, setNames] = useState<Map<string, string>>(new Map());
  useEffect(() => { if (s.data) publicProfiles(s.data.map((p) => p.id)).then((m) => setNames(new Map([...m].map(([k, v]) => [k, displayName(v)])))); }, [s.data]);
  return (
    <div className="card form">
      <h3>إسناد إلى بائع</h3>
      <select className="input" disabled={busy || s.loading} value={current ?? ''} onChange={(e) => void run(() => A.assignStaff(orderId, e.target.value || null), 'تم الإسناد').then((ok) => ok && onDone())}>
        <option value="">بدون إسناد</option>
        {(s.data ?? []).filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.fullName || names.get(p.id) || p.email}{p.role === 'owner' ? ' (المالك)' : ''}</option>)}
      </select>
    </div>
  );
}
