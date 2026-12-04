import {
  addDoc, collection, deleteDoc, doc, getAggregateFromServer, getCountFromServer, getDoc, getDocs, limit, orderBy, query, serverTimestamp,
  setDoc, sum, updateDoc, where, writeBatch, type Query,
} from 'firebase/firestore';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth, db } from './firebase';
import { allSections, compressImage } from './data';
import { iso, toBanner, toOrder, toP2p, toProduct, toProfile, type Banner, type P2pAsset, type PaymentMethod, type Perms, type Pricing, type PricePackage, type Product, type Profile } from './models';
import { notifyServer } from './push';

/** Seller / owner management, one-to-one with the Android AdminRepository + PaymentRepository. Every write is checked by the rules. */

const uid = () => { const u = auth.currentUser?.uid; if (!u) throw new Error('not signed in'); return u; };
export const DEFAULT_PERMS: Perms = { manageProducts: false, updateOrders: true, manageP2p: false, viewStats: false };
export const PERM_LABELS: [keyof Perms, string, string][] = [
  ['manageProducts', 'إدارة المنتجات', 'إضافة وتعديل وحذف المنتجات في الأقسام المسموحة'],
  ['updateOrders', 'تحديث حالة الطلبات', 'تأكيد الدفع والتسليم وإغلاق الطلبات المسندة إليه'],
  ['manageP2p', 'إدارة أسعار P2P', 'تعديل أسعار شراء وبيع العملات الرقمية'],
  ['viewStats', 'الإحصائيات', 'رؤية أرقام المبيعات الخاصة بطلباته'],
];
const permsMap = (p: Perms) => ({ manageProducts: !!p.manageProducts, updateOrders: !!p.updateOrders, manageP2p: !!p.manageP2p, viewStats: !!p.viewStats });

// ------------------------------------------------------------------ dashboard
export interface Stats { total: number; open: number; paid: number; delivered: number; closed: number; revenueUsd: number; revenueDzd: number; conversations: number; unassigned: number; products: number; staff: number; customers: number }
export async function stats(me: Profile): Promise<Stats> {
  const owner = me.role === 'owner';
  const orders: Query = owner ? collection(db, 'orders') : query(collection(db, 'orders'), where('staffId', '==', me.id));
  const count = (q: Query) => getCountFromServer(q).then((r) => r.data().count, () => 0);
  const paidLike = query(orders, where('status', 'in', ['paid', 'delivered', 'closed']));
  const revenue = async (f: 'totalUsd' | 'totalDzd') => {
    try { return (await getAggregateFromServer(paidLike, { s: sum(f) })).data().s ?? 0; }
    catch { try { return (await getDocs(query(paidLike, limit(2000)))).docs.reduce((a, d) => a + ((d.get(f) as number) ?? 0), 0); } catch { return 0; } }
  };
  const convs: Query = owner ? collection(db, 'conversations') : query(collection(db, 'conversations'), where('staffId', '==', me.id));
  const products: Query = owner ? collection(db, 'products') : query(collection(db, 'products'), where('sellerId', '==', me.id));
  const users = collection(db, 'users');
  const [total, open, paid, delivered, closed, revenueUsd, revenueDzd, conversations, unassigned, pc, staff, customers] = await Promise.all([
    count(orders), count(query(orders, where('status', '==', 'open'))), count(query(orders, where('status', '==', 'paid'))),
    count(query(orders, where('status', '==', 'delivered'))), count(query(orders, where('status', '==', 'closed'))),
    revenue('totalUsd'), revenue('totalDzd'), count(convs),
    owner ? count(query(collection(db, 'orders'), where('staffId', '==', null), where('status', 'in', ['open', 'paid', 'delivered']))) : 0,
    count(products), owner ? count(query(users, where('role', '==', 'staff'))) : 0, owner ? count(query(users, where('role', '==', 'customer'))) : 0,
  ]);
  return { total, open, paid, delivered, closed, revenueUsd, revenueDzd, conversations, unassigned, products: pc, staff, customers };
}

// ------------------------------------------------------------------ products
export async function managedProducts(me: Profile): Promise<Product[]> {
  const q = me.role === 'owner' ? collection(db, 'products') : query(collection(db, 'products'), where('sellerId', '==', me.id));
  return (await getDocs(q)).docs.map(toProduct).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}
export async function productForEdit(id: string): Promise<Product> {
  const d = await getDoc(doc(db, 'products', id));
  if (!d.exists()) throw new Error('المنتج غير موجود');
  return toProduct(d);
}
/** Sections a seller may sell in = the ones the owner listed in his profile (what the rules check). Owner: all. */
export async function mySectionIds(me: Profile): Promise<Set<string> | null> {
  if (me.role === 'owner') return null;
  const d = await getDoc(doc(db, 'users', me.id));
  return new Set((d.get('sections') as string[] | undefined) ?? me.sections);
}
export interface ProductInput {
  categoryId: string; sectionId: string | null; name: string; description: string | null; priceUsd: number; priceDzd: number;
  stock: number | null; available: boolean; images: string[]; pricing: Pricing; unit: string | null; packages: PricePackage[];
  unitBase: number; minAmount: number | null; maxAmount: number | null; inputLabel: string | null; sellerId: string | null;
}
export async function saveProduct(id: string | null, x: ProductInput, me: Profile) {
  const data = {
    categoryId: x.categoryId, sectionId: x.sectionId, name: x.name.trim().slice(0, 120), description: x.description?.trim().slice(0, 2000) || null,
    priceUsd: x.priceUsd, priceDzd: x.priceDzd, stock: x.stock, available: x.available, images: x.images.slice(0, 8), updatedAt: serverTimestamp(),
    pricing: x.pricing, unit: x.unit?.trim().slice(0, 20) || null,
    packages: x.pricing === 'packages' ? x.packages.slice(0, 20).map((k) => ({ amount: k.amount, priceDzd: k.priceDzd, priceUsd: k.priceUsd })) : [],
    unitBase: x.pricing === 'perUnit' ? x.unitBase : 1,
    minAmount: x.pricing === 'perUnit' ? x.minAmount : null, maxAmount: x.pricing === 'perUnit' ? x.maxAmount : null,
    inputLabel: x.inputLabel?.trim().slice(0, 40) || null,
    sellerId: me.role === 'owner' ? x.sellerId : me.id,
  };
  if (id) await updateDoc(doc(db, 'products', id), data);
  else await addDoc(collection(db, 'products'), { ...data, createdAt: serverTimestamp() });
}
export const deleteProduct = (id: string) => deleteDoc(doc(db, 'products', id));

function toBase64(buf: ArrayBuffer) {
  const b = new Uint8Array(buf); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
/** Catalog image (product / section / banner) compressed and stored in /media → "media:<id>". */
export async function uploadCatalogImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/') && !/\.(heic|heif|jpe?g|png|webp)$/i.test(file.name)) throw new Error('يجب اختيار صورة');
  const blob = await compressImage(file, 1000);
  const ref = await addDoc(collection(db, 'media'), { data: toBase64(await blob.arrayBuffer()), mime: 'image/jpeg', createdBy: uid(), createdAt: serverTimestamp() });
  return `media:${ref.id}`;
}

// ------------------------------------------------------------------ orders (owner)
export async function assignStaff(orderId: string, staffId: string | null) {
  const b = writeBatch(db);
  b.update(doc(db, 'orders', orderId), { staffId, updatedAt: serverTimestamp() });
  (await getDocs(query(collection(db, 'conversations'), where('orderId', '==', orderId)))).docs.forEach((d) => b.update(d.ref, { staffId }));
  await b.commit();
  if (staffId) notifyServer('assigned', { orderId });
}

// ------------------------------------------------------------------ payments & commission
export async function methodsOf(ownerId: string): Promise<PaymentMethod[]> {
  const list = ((await getDoc(doc(db, 'paymentMethods', ownerId))).get('methods') as Record<string, unknown>[] | undefined) ?? [];
  return list.map((m) => ({ type: String(m.type ?? 'other'), title: String(m.title ?? ''), account: String(m.account ?? ''), holder: (m.holder as string) ?? null, note: (m.note as string) ?? null }));
}
export async function saveMethods(ownerId: string, list: PaymentMethod[]) {
  await setDoc(doc(db, 'paymentMethods', ownerId), {
    methods: list.slice(0, 8).map((m) => ({ type: m.type, title: m.title.trim().slice(0, 40), account: m.account.trim().slice(0, 120),
      holder: m.holder?.trim().slice(0, 80) || null, note: m.note?.trim().slice(0, 200) || null })),
    updatedAt: serverTimestamp(),
  });
}
export async function commissionPct(): Promise<number> {
  return ((await getDoc(doc(db, 'config/payments'))).get('commissionPct') as number | undefined) ?? 0;
}
export async function saveCommissionPct(pct: number) {
  if (!(pct >= 0 && pct <= 50)) throw new Error('النسبة يجب أن تكون بين 0 و 50%.');
  await setDoc(doc(db, 'config/payments'), { commissionPct: pct, updatedAt: serverTimestamp() });
}
export interface Settlement { id: string; sellerId: string; amountDzd: number; amountUsd: number; note?: string | null; createdAt: string }
export async function settlements(sellerId: string): Promise<Settlement[]> {
  return (await getDocs(query(collection(db, 'settlements'), where('sellerId', '==', sellerId)))).docs.map((d) => ({
    id: d.id, sellerId, amountDzd: (d.get('amountDzd') as number) ?? 0, amountUsd: (d.get('amountUsd') as number) ?? 0,
    note: (d.get('note') as string) ?? null, createdAt: iso(d.get('createdAt')) ?? '',
  })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function addSettlement(sellerId: string, dzd: number, usd: number, note: string | null) {
  await addDoc(collection(db, 'settlements'), { sellerId, amountDzd: dzd, amountUsd: usd, note: note?.trim().slice(0, 200) || null, createdBy: uid(), createdAt: serverTimestamp() });
}
export interface Summary { confirmed: number; salesDzd: number; salesUsd: number; comDzd: number; comUsd: number; paidDzd: number; paidUsd: number }
export async function commissionSummary(sellerId: string): Promise<Summary> {
  const orders = (await getDocs(query(collection(db, 'orders'), where('staffId', '==', sellerId), limit(2000)))).docs.map(toOrder).filter((o) => o.status !== 'open');
  const paid = await settlements(sellerId);
  return {
    confirmed: orders.length, salesDzd: orders.reduce((a, o) => a + o.totalDzd, 0), salesUsd: orders.reduce((a, o) => a + o.totalUsd, 0),
    comDzd: orders.reduce((a, o) => a + o.totalDzd * (o.commissionPct ?? 0) / 100, 0), comUsd: orders.reduce((a, o) => a + o.totalUsd * (o.commissionPct ?? 0) / 100, 0),
    paidDzd: paid.reduce((a, s) => a + s.amountDzd, 0), paidUsd: paid.reduce((a, s) => a + s.amountUsd, 0),
  };
}

// ------------------------------------------------------------------ people (owner)
export async function staffList(): Promise<Profile[]> {
  return (await getDocs(query(collection(db, 'users'), where('role', 'in', ['staff', 'owner'])))).docs.map(toProfile);
}
export async function customers(): Promise<Profile[]> {
  return (await getDocs(query(collection(db, 'users'), where('role', '==', 'customer'), orderBy('createdAt', 'desc'), limit(500)))).docs.map(toProfile);
}
export async function userProfile(id: string): Promise<Profile> { return toProfile(await getDoc(doc(db, 'users', id))); }
export const setUserActive = (id: string, active: boolean) => updateDoc(doc(db, 'users', id), { active, updatedAt: serverTimestamp() });
export async function setRole(id: string, role: 'customer' | 'staff') {
  const snap = await getDoc(doc(db, 'users', id));
  const b = writeBatch(db);
  b.update(snap.ref, { role, perms: DEFAULT_PERMS, sections: [], updatedAt: serverTimestamp() });
  b.set(doc(db, 'publicProfiles', id), { displayName: snap.get('fullName') ?? null, avatarUrl: snap.get('avatarUrl') ?? null, role });
  await b.commit();
}
export const setPermissions = (id: string, p: Perms, sections: string[]) =>
  updateDoc(doc(db, 'users', id), { perms: permsMap(p), sections: [...new Set(sections)], updatedAt: serverTimestamp() });
export const sendReset = (email: string) => sendPasswordResetEmail(auth, email);

export interface Invite { email: string; name?: string | null; perms: Perms; sections: string[]; createdAt: string; acceptedBy?: string | null }
export async function invites(): Promise<Invite[]> {
  return (await getDocs(collection(db, 'invites'))).docs.map((d) => ({
    email: d.id, name: (d.get('name') as string) ?? null, perms: { ...DEFAULT_PERMS, ...(d.get('perms') ?? {}) }, sections: (d.get('sections') as string[]) ?? [],
    createdAt: iso(d.get('createdAt')) ?? '', acceptedBy: (d.get('acceptedBy') as string) ?? null,
  })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function invite(email: string, name: string | null, perms: Perms, sections: string[]) {
  const e = email.trim().toLowerCase();
  if (!/^[^@ ]+@[^@ ]+[.][^@ ]+$/.test(e)) throw new Error('البريد الإلكتروني غير صحيح.');
  await setDoc(doc(db, 'invites', e), { email: e, name: name?.trim() || null, perms: permsMap(perms), sections: [...new Set(sections)], createdBy: uid(),
    createdAt: serverTimestamp(), acceptedBy: null, acceptedAt: null });
}
export const deleteInvite = (email: string) => deleteDoc(doc(db, 'invites', email));

// ------------------------------------------------------------------ catalog structure (owner)
export const updateCategory = (id: string, x: { name: string; description?: string | null; sortOrder: number; active: boolean }) =>
  updateDoc(doc(db, 'categories', id), { name: x.name.trim().slice(0, 80), description: x.description?.trim().slice(0, 300) || null, sortOrder: x.sortOrder, active: x.active });
export async function allCategoriesAdmin() {
  const { toCategory } = await import('./models');
  return (await getDocs(collection(db, 'categories'))).docs.map(toCategory).sort((a, b) => a.sortOrder - b.sortOrder);
}
export async function allSectionsAdmin() {
  const { toSection } = await import('./models');
  return (await getDocs(collection(db, 'sections'))).docs.map(toSection).sort((a, b) => a.sortOrder - b.sortOrder);
}
export interface SectionInput { categoryId: string; name: string; description: string | null; imageUrl: string | null; assignedStaffId: string | null; sortOrder: number; active: boolean }
export async function saveSection(id: string | null, x: SectionInput) {
  const data = { categoryId: x.categoryId, name: x.name.trim().slice(0, 80), description: x.description?.trim().slice(0, 300) || null, imageUrl: x.imageUrl,
    assignedStaffId: x.assignedStaffId, sortOrder: x.sortOrder, active: x.active };
  if (id) await updateDoc(doc(db, 'sections', id), data); else await addDoc(collection(db, 'sections'), { ...data, createdAt: serverTimestamp() });
  await allSections(true);
}
export const deleteSection = (id: string) => deleteDoc(doc(db, 'sections', id));

export async function allBanners(): Promise<Banner[]> { return (await getDocs(collection(db, 'banners'))).docs.map(toBanner).sort((a, b) => a.sortOrder - b.sortOrder); }
export async function saveBanner(id: string | null, x: Omit<Banner, 'id'>) {
  const data = { title: x.title.trim().slice(0, 80), subtitle: x.subtitle?.trim().slice(0, 160) || null, imageUrl: x.imageUrl ?? null,
    categorySlug: x.categorySlug || null, sortOrder: x.sortOrder, active: x.active };
  if (id) await setDoc(doc(db, 'banners', id), data); else await addDoc(collection(db, 'banners'), data);
}
export const deleteBanner = (id: string) => deleteDoc(doc(db, 'banners', id));

export async function allP2p(): Promise<P2pAsset[]> { return (await getDocs(collection(db, 'p2pAssets'))).docs.map(toP2p).sort((a, b) => a.sortOrder - b.sortOrder); }
export async function saveP2p(id: string | null, x: Omit<P2pAsset, 'id' | 'sortOrder' | 'updatedAt'>) {
  const data = { code: x.code.trim().toUpperCase().slice(0, 12), name: x.name.trim().slice(0, 60), network: x.network?.trim().slice(0, 30) || null,
    buyPriceDzd: x.buyPriceDzd, sellPriceDzd: x.sellPriceDzd, minAmount: x.minAmount ?? null, maxAmount: x.maxAmount ?? null, active: x.active, updatedAt: serverTimestamp() };
  if (id) await updateDoc(doc(db, 'p2pAssets', id), data);
  else await addDoc(collection(db, 'p2pAssets'), { ...data, sortOrder: (await getDocs(collection(db, 'p2pAssets'))).size });
}
export const deleteP2p = (id: string) => deleteDoc(doc(db, 'p2pAssets', id));
