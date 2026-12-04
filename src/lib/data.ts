import {
  collection, deleteDoc, doc, documentId, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc,
  updateDoc, where, writeBatch, type Query,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  isPackages, isPerUnit, toBanner, toCategory, toConversation, toMessage, toOrder, toP2p, toProduct, toPublicProfile, toSection,
  unitPrices, type Attachment, type Banner, type Category, type Conversation, type Message, type Order, type OrderStatus,
  type P2pAsset, type PaymentMethod, type Product, type Profile, type PublicProfile, type Role, type Section,
} from './models';
import type { CartLine } from './cart';
import { notifyServer } from './push';

/** Firestore access, one-to-one with the Android repositories (Catalog, Order, Chat, Payment, Media). */

const uidOrThrow = () => { const u = auth.currentUser?.uid; if (!u) throw new Error('not signed in'); return u; };
const newest = (l: Product[]) => l.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
const products = () => query(collection(db, 'products'), where('available', '==', true));

// ======================================================================== catalog
let catCache: Category[] | null = null;
let secCache: Section[] | null = null;

export async function categories(force = false): Promise<Category[]> {
  if (catCache && !force) return catCache;
  const s = await getDocs(collection(db, 'categories'));
  return (catCache = s.docs.map(toCategory).filter((c) => c.active).sort((a, b) => a.sortOrder - b.sortOrder));
}
export async function allSections(force = false): Promise<Section[]> {
  if (secCache && !force) return secCache;
  const s = await getDocs(collection(db, 'sections'));
  return (secCache = s.docs.map(toSection).filter((x) => x.active).sort((a, b) => a.sortOrder - b.sortOrder));
}
export const category = async (slug: string) => (await categories()).find((c) => c.slug === slug || c.id === slug) ?? null;
export const section = async (id: string) => (await allSections()).find((s) => s.id === id) ?? (await allSections(true)).find((s) => s.id === id) ?? null;

export async function productsBySection(sectionId: string) {
  return newest((await getDocs(query(products(), where('sectionId', '==', sectionId)))).docs.map(toProduct));
}
export async function productsByCategory(categoryId: string) {
  return newest((await getDocs(query(products(), where('categoryId', '==', categoryId)))).docs.map(toProduct));
}
export async function latestProducts(n = 12) {
  return (await getDocs(query(collection(db, 'products'), where('available', '==', true), orderBy('createdAt', 'desc'), limit(n)))).docs.map(toProduct);
}
export async function allProducts() { return newest((await getDocs(products())).docs.map(toProduct)); }
export async function sellerProducts(sellerId: string) {
  return newest((await getDocs(query(products(), where('sellerId', '==', sellerId)))).docs.map(toProduct));
}
export async function product(id: string): Promise<Product> {
  const d = await getDoc(doc(db, 'products', id));
  if (!d.exists()) throw new Error('المنتج غير موجود');
  return toProduct(d);
}
export async function search(q: string) {
  const t = q.trim().toLowerCase();
  if (!t) return [];
  return (await allProducts()).filter((p) => p.name.toLowerCase().includes(t) || (p.description ?? '').toLowerCase().includes(t)).slice(0, 50);
}
export async function banners(): Promise<Banner[]> {
  return (await getDocs(query(collection(db, 'banners'), where('active', '==', true)))).docs.map(toBanner).sort((a, b) => a.sortOrder - b.sortOrder);
}
export async function p2pAssets(): Promise<P2pAsset[]> {
  return (await getDocs(collection(db, 'p2pAssets'))).docs.map(toP2p).filter((a) => a.active).sort((a, b) => a.sortOrder - b.sortOrder);
}

// ------------------------------------------------------------------------ favorites
export async function favoriteIds(): Promise<Set<string>> {
  const uid = auth.currentUser?.uid; if (!uid) return new Set();
  return new Set((await getDocs(collection(db, 'users', uid, 'favorites'))).docs.map((d) => d.id));
}
export async function favorites(): Promise<Product[]> {
  const ids = [...(await favoriteIds())];
  const out: Product[] = [];
  for (let i = 0; i < ids.length; i += 10) {
    const chunk = ids.slice(i, i + 10);
    try { out.push(...(await getDocs(query(products(), where(documentId(), 'in', chunk)))).docs.map(toProduct)); } catch { /* skip */ }
  }
  return out;
}
export async function setFavorite(productId: string, on: boolean) {
  const ref = doc(db, 'users', uidOrThrow(), 'favorites', productId);
  if (on) await setDoc(ref, { createdAt: serverTimestamp() }); else await deleteDoc(ref);
}

// ======================================================================== profiles
const profileCache = new Map<string, PublicProfile>();
export async function publicProfiles(ids: string[]): Promise<Map<string, PublicProfile>> {
  const missing = [...new Set(ids.filter((i) => i && !profileCache.has(i)))];
  for (let i = 0; i < missing.length; i += 10) {
    try {
      (await getDocs(query(collection(db, 'publicProfiles'), where(documentId(), 'in', missing.slice(i, i + 10)))))
        .docs.forEach((d) => profileCache.set(d.id, toPublicProfile(d)));
    } catch { /* not readable */ }
  }
  return new Map(ids.filter((i) => profileCache.has(i)).map((i) => [i, profileCache.get(i)!]));
}
export const displayName = (p?: PublicProfile | null) => p?.displayName?.trim() || 'مستخدم';

// ======================================================================== orders
const ordersQuery = (uid: string, role: Role): Query => {
  const base = collection(db, 'orders');
  if (role === 'customer') return query(base, where('customerId', '==', uid));
  if (role === 'staff') return query(base, where('staffId', '==', uid));
  return query(base);
};
export async function visibleOrders(profile: Profile, onlyMine = false): Promise<Order[]> {
  const q = ordersQuery(profile.id, onlyMine ? 'customer' : profile.role);
  return (await getDocs(query(q, orderBy('createdAt', 'desc'), limit(300)))).docs.map(toOrder);
}
export async function order(id: string): Promise<Order> {
  const d = await getDoc(doc(db, 'orders', id));
  if (!d.exists()) throw new Error('الطلب غير موجود');
  return toOrder(d);
}
function reference() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint32Array(8));
  return 'MK-' + Array.from(r, (v) => abc[v % abc.length]).join('');
}

export interface CreatedOrder { orderId: string; conversationId: string; reference: string; key: string }

/** One order + conversation + first message per cart line, each in one atomic batch checked by the rules. */
export async function checkout(lines: CartLine[], note: string | null, keyOf: (l: CartLine) => string): Promise<{ created: CreatedOrder[]; failed: string[]; lastError?: unknown }> {
  const uid = uidOrThrow();
  const created: CreatedOrder[] = []; const failed: string[] = []; let lastError: unknown;
  const cleanNote = note?.trim() ? note.trim().slice(0, 500) : null;
  for (const line of lines) {
    try {
      const p = await product(line.productId);
      if (!p.available) throw new Error('no available products');
      const prices = unitPrices(p, line.packageIndex ?? null, line.amount ?? null);
      if (!prices) throw new Error('no available products');
      const [unitUsd, unitDzd] = prices;
      const qty = isPerUnit(p) ? 1 : line.quantity;
      const units = isPackages(p) ? p.packages[line.packageIndex!].amount : isPerUnit(p) ? line.amount! : null;
      if (p.inputLabel?.trim() && !line.input?.trim()) throw new Error('input_required');
      if (p.stock != null && p.stock < qty) throw new Error('insufficient stock');
      let staffId: string | null = p.sellerId ?? null;
      if (!staffId && p.sectionId) staffId = ((await getDoc(doc(db, 'sections', p.sectionId))).get('assignedStaffId') as string | undefined) ?? null;
      const sectionName = p.sectionId ? (await section(p.sectionId))?.name : null;
      const ref = reference();
      const totalUsd = unitUsd * qty; const totalDzd = unitDzd * qty;
      const now = serverTimestamp();
      const orderRef = doc(collection(db, 'orders'));
      const convRef = doc(collection(db, 'conversations'));
      const input = p.inputLabel ? line.input?.trim().slice(0, 100) ?? null : null;
      const body = `مرحباً، أرغب في إتمام الطلب ${ref}: ${p.name}${units != null ? ` — ${units} ${p.unit ?? ''}`.trimEnd() : ''} × ${qty}.` +
        (input ? `\n${p.inputLabel ?? 'معلومة'}: ${input}` : '') +
        `\nالإجمالي: ${totalUsd.toFixed(2)} USD / ${Math.trunc(totalDzd)} DZD` + (cleanNote ? `\nملاحظة: ${cleanNote}` : '');
      const b = writeBatch(db);
      b.set(orderRef, {
        reference: ref, customerId: uid, staffId, sectionId: p.sectionId ?? null, status: 'open', totalUsd, totalDzd, note: cleanNote,
        items: [{
          productId: p.id, productName: p.name, imageUrl: p.images[0] ?? null, quantity: qty, unitPriceUsd: unitUsd, unitPriceDzd: unitDzd,
          amount: units, packageIndex: isPackages(p) ? line.packageIndex : null, unit: units != null ? p.unit ?? null : null, input,
        }],
        createdAt: now, updatedAt: now, paidAt: null, deliveredAt: null, closedAt: null,
      });
      if (p.stock != null) b.update(doc(db, 'products', p.id), { stock: p.stock - qty, lastOrderId: orderRef.id });
      b.set(convRef, {
        customerId: uid, staffId, orderId: orderRef.id, productId: null, sectionId: p.sectionId ?? null,
        subject: (`طلب ${ref}` + (sectionName ? ` — ${sectionName}` : '')).slice(0, 140),
        lastMessage: body.slice(0, 200), lastMessageAt: now, lastSenderId: uid, createdAt: now,
      });
      b.set(doc(collection(convRef, 'messages')), { senderId: uid, body, attachment: null, createdAt: now });
      await b.commit();
      created.push({ orderId: orderRef.id, conversationId: convRef.id, reference: ref, key: keyOf(line) });
      notifyServer('order', { orderId: orderRef.id });
    } catch (e) {
      failed.push(line.name); lastError = e;
    }
  }
  return { created, failed, lastError };
}

/** Seller / owner: change an order's status (timestamps and commission stamped like the Android app). */
export async function updateStatus(o: Order, status: OrderStatus) {
  const now = serverTimestamp();
  const patch: Record<string, string | number | ReturnType<typeof serverTimestamp>> = { status, updatedAt: now };
  if (status !== 'open' && !o.paidAt) patch.paidAt = now;
  if ((status === 'delivered' || status === 'closed') && !o.deliveredAt) patch.deliveredAt = now;
  if (status === 'closed') patch.closedAt = now;
  if (status !== 'open' && o.commissionPct == null) {
    patch.commissionPct = await getDoc(doc(db, 'config/payments')).then((d) => (d.get('commissionPct') as number | undefined) ?? 0, () => 0);
  }
  await updateDoc(doc(db, 'orders', o.id), patch);
  notifyServer('status', { orderId: o.id });
}

// ======================================================================== payments
export async function paymentMethods(order: Order): Promise<PaymentMethod[]> {
  const d = await getDoc(doc(db, 'paymentMethods', order.staffId ?? 'store'));
  const list = (d.get('methods') as Record<string, unknown>[] | undefined) ?? [];
  return list.map((m) => ({ type: String(m.type ?? 'other'), title: String(m.title ?? ''), account: String(m.account ?? ''), holder: (m.holder as string) ?? null, note: (m.note as string) ?? null }));
}
export async function claimPayment(orderId: string, method: string) {
  await updateDoc(doc(db, 'orders', orderId), { paymentClaim: { method: method.slice(0, 60), at: serverTimestamp() }, updatedAt: serverTimestamp() });
  notifyServer('paymentClaim', { orderId });
}

// ======================================================================== chat
const convs = () => collection(db, 'conversations');
export function conversationsQuery(uid: string, role: Role): Query {
  const base = role === 'customer' ? query(convs(), where('customerId', '==', uid)) : role === 'staff' ? query(convs(), where('staffId', '==', uid)) : query(convs());
  return query(base, orderBy('lastMessageAt', 'desc'), limit(200));
}
export async function conversation(id: string): Promise<Conversation> {
  const d = await getDoc(doc(db, 'conversations', id));
  if (!d.exists()) throw new Error('المحادثة غير موجودة');
  return toConversation(d);
}
export async function conversationForOrder(o: Order, uid: string, role: Role): Promise<string | null> {
  let q = query(convs(), where('orderId', '==', o.id));
  if (role === 'customer') q = query(q, where('customerId', '==', uid)); else if (role === 'staff') q = query(q, where('staffId', '==', uid));
  return (await getDocs(query(q, limit(1)))).docs[0]?.id ?? null;
}
export function listenMessages(cid: string, cb: (m: Message[]) => void, onError: (e: unknown) => void) {
  return onSnapshot(query(collection(db, 'conversations', cid, 'messages'), orderBy('createdAt'), limit(500)),
    { includeMetadataChanges: true }, (s) => cb(s.docs.map(toMessage)), onError);
}

/** Opens (or reuses) a conversation with the seller of a product / section, or support when both are null. */
export async function startConversation(productId: string | null, sectionId: string | null, subject: string | null): Promise<string> {
  const uid = uidOrThrow();
  const prod = productId ? await getDoc(doc(db, 'products', productId)) : null;
  const sec: string | null = (prod?.get('sectionId') as string | undefined) ?? sectionId ?? null;
  let staffId: string | null = (prod?.get('sellerId') as string | undefined) ?? null;
  if (!staffId && sec) staffId = ((await getDoc(doc(db, 'sections', sec))).get('assignedStaffId') as string | undefined) ?? null;
  const existing = await getDocs(query(convs(), where('customerId', '==', uid), where('orderId', '==', null),
    where('productId', '==', productId), where('sectionId', '==', sec), limit(1)));
  if (!existing.empty) return existing.docs[0].id;
  const ref = doc(convs());
  await setDoc(ref, {
    customerId: uid, staffId, orderId: null, productId, sectionId: sec, subject: (subject ?? 'الدعم الفني').slice(0, 140), lastMessage: null,
    lastMessageAt: serverTimestamp(), lastSenderId: uid, createdAt: serverTimestamp(),
  });
  return ref.id;
}

/** Message (+ optional file stored in Firestore) + conversation preview, in one batch. */
export async function sendMessage(cid: string, body: string | null, file?: PreparedFile | null) {
  const uid = uidOrThrow();
  const b = writeBatch(db);
  let attachment: Attachment | null = null;
  if (file) {
    const fref = doc(collection(db, 'conversations', cid, 'files'));
    b.set(fref, { data: file.data, mime: file.mime, name: file.name, createdBy: uid, createdAt: serverTimestamp() });
    attachment = { path: `conversations/${cid}/files/${fref.id}`, type: file.type, name: file.name };
    mediaCache.set(`chatfile:${cid}/${fref.id}`, Promise.resolve(`data:${file.mime};base64,${file.data}`));
  }
  const text = body?.trim() ? body.trim().slice(0, 4000) : null;
  const mref = doc(collection(db, 'conversations', cid, 'messages'));
  b.set(mref, { senderId: uid, body: text, attachment, createdAt: serverTimestamp() });
  const preview = text ?? (attachment?.type === 'image' ? '📷 صورة' : '📄 ملف PDF');
  b.update(doc(db, 'conversations', cid), { lastMessage: preview.slice(0, 200), lastMessageAt: serverTimestamp(), lastSenderId: uid });
  await b.commit();
  notifyServer('message', { conversationId: cid, messageId: mref.id });
}

// ======================================================================== media (images stored inside Firestore)
const MAX_BYTES = 650_000;
const mediaCache = new Map<string, Promise<string>>();

/** "media:<id>", "chatfile:<cid>/<fid>" or a conversations/… path → data: URL. https URLs are returned as is. */
export function mediaUrl(ref: string): Promise<string> {
  if (/^https:\/\//.test(ref)) return Promise.resolve(ref);
  const key = ref.startsWith('conversations/') ? 'chatfile:' + ref.replace(/^conversations\//, '').replace('/files/', '/') : ref;
  let p = mediaCache.get(key);
  if (!p) {
    p = (async () => {
      let d;
      if (key.startsWith('media:')) d = await getDoc(doc(db, 'media', key.slice(6)));
      else if (key.startsWith('chatfile:')) { const [cid, fid] = key.slice(9).split('/'); d = await getDoc(doc(db, 'conversations', cid, 'files', fid)); }
      else throw new Error('unknown media');
      const data = d.get('data') as string | undefined;
      if (!data) throw new Error('missing');
      return `data:${(d.get('mime') as string) ?? 'image/jpeg'};base64,${data}`;
    })();
    p.catch(() => mediaCache.delete(key));
    mediaCache.set(key, p);
  }
  return p;
}

export interface PreparedFile { data: string; mime: string; name: string; type: 'image' | 'pdf' }

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
/** Compresses an image to JPEG (max side maxSide) until it fits the Firestore document limit. */
export async function compressImage(file: File, maxSide = 1280): Promise<Blob> {
  const img = await loadImage(file);
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  for (let q = 0.85; q >= 0.35; q -= 0.1) {
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error('الصورة كبيرة جداً');
}
export async function prepareChatFile(file: File): Promise<PreparedFile> {
  const name = (file.name || 'file').slice(0, 200);
  if (file.type.startsWith('video/')) throw new Error('إرسال الفيديو غير متاح. أرسل صورة أو PDF.');
  if (file.type === 'application/pdf') {
    if (file.size > MAX_BYTES) throw new Error('حجم ملف PDF يتجاوز 650 كيلوبايت');
    return { data: toBase64(await file.arrayBuffer()), mime: 'application/pdf', name, type: 'pdf' };
  }
  if (file.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp)$/i.test(file.name)) {
    const blob = await compressImage(file);
    return { data: toBase64(await blob.arrayBuffer()), mime: 'image/jpeg', name, type: 'image' };
  }
  throw new Error('نوع الملف غير مدعوم');
}
