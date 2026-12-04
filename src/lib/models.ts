import type { DocumentData, DocumentSnapshot, Timestamp } from 'firebase/firestore';

/** Firestore documents → plain objects, mirroring the Android app (data/Mappers.kt). */

export type Role = 'customer' | 'staff' | 'owner';

export interface Perms { manageProducts: boolean; updateOrders: boolean; manageP2p: boolean; viewStats: boolean }
export interface Profile {
  id: string; email?: string | null; fullName?: string | null; avatarUrl?: string | null;
  role: Role; active: boolean; perms: Perms; sections: string[];
}
export interface PublicProfile { id: string; displayName?: string | null; avatarUrl?: string | null; role: Role }
export interface Category { id: string; slug: string; name: string; description?: string | null; colorKey?: string | null; sortOrder: number; active: boolean }
export interface Section { id: string; categoryId: string; name: string; description?: string | null; imageUrl?: string | null; assignedStaffId?: string | null; sortOrder: number; active: boolean }
export interface PricePackage { amount: number; priceDzd: number; priceUsd: number }
export type Pricing = 'fixed' | 'packages' | 'perUnit';
export interface Product {
  id: string; categoryId: string; sectionId?: string | null; name: string; description?: string | null;
  priceUsd: number; priceDzd: number; stock: number | null; available: boolean; images: string[]; createdAt?: string | null;
  pricing: Pricing; unit?: string | null; packages: PricePackage[]; unitBase: number; minAmount?: number | null; maxAmount?: number | null;
  inputLabel?: string | null; sellerId?: string | null;
}
export interface Banner { id: string; title: string; subtitle?: string | null; imageUrl?: string | null; categorySlug?: string | null; sortOrder: number; active: boolean }
export interface P2pAsset { id: string; code: string; name: string; network?: string | null; buyPriceDzd: number; sellPriceDzd: number; minAmount?: number | null; maxAmount?: number | null; active: boolean; sortOrder: number; updatedAt?: string | null }
export type OrderStatus = 'open' | 'paid' | 'delivered' | 'closed';
export interface OrderItem {
  productId?: string | null; productName: string; imageUrl?: string | null; quantity: number; unitPriceUsd: number; unitPriceDzd: number;
  amount?: number | null; unit?: string | null; input?: string | null;
}
export interface Order {
  id: string; reference: string; customerId: string; staffId?: string | null; sectionId?: string | null; status: OrderStatus;
  totalUsd: number; totalDzd: number; note?: string | null; createdAt: string; updatedAt?: string | null; paidAt?: string | null;
  deliveredAt?: string | null; closedAt?: string | null; items: OrderItem[]; commissionPct?: number | null;
  paymentClaim?: { method: string; at: string } | null;
}
export interface Conversation {
  id: string; customerId: string; staffId?: string | null; orderId?: string | null; productId?: string | null; sectionId?: string | null;
  subject?: string | null; lastMessage?: string | null; lastMessageAt?: string | null; lastSenderId?: string | null; createdAt?: string | null;
}
export interface Attachment { path: string; type: 'image' | 'pdf'; name?: string | null }
export interface Message { id: string; senderId: string; body?: string | null; attachment?: Attachment | null; createdAt: string; pending?: boolean }
export interface PaymentMethod { type: string; title: string; account: string; holder?: string | null; note?: string | null }

export const STATUS_LABEL: Record<OrderStatus, string> = { open: 'مفتوح', paid: 'تم الدفع', delivered: 'تم التسليم', closed: 'مغلق' };
export const PAYMENT_TYPES: Record<string, string> = {
  baridimob: 'بريدي موب (RIP)', ccp: 'CCP بريد الجزائر', redotpay: 'RedotPay', binance: 'Binance Pay', usdt: 'USDT (TRC20)', other: 'أخرى',
};

const num = (v: unknown, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
const numOrNull = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === 'string' ? v : null);
export function iso(v: unknown): string | null {
  if (!v) return null;
  const t = v as Timestamp;
  if (typeof t.toDate === 'function') return t.toDate().toISOString();
  return typeof v === 'string' ? v : null;
}
const data = (d: DocumentSnapshot): DocumentData => d.data({ serverTimestamps: 'estimate' }) ?? {};

export function toProfile(d: DocumentSnapshot): Profile {
  const x = data(d); const p = (x.perms ?? {}) as Partial<Perms>;
  return {
    id: d.id, email: str(x.email), fullName: str(x.fullName), avatarUrl: str(x.avatarUrl),
    role: x.role === 'owner' || x.role === 'staff' ? x.role : 'customer', active: x.active !== false,
    perms: { manageProducts: !!p.manageProducts, updateOrders: p.updateOrders !== false, manageP2p: !!p.manageP2p, viewStats: !!p.viewStats },
    sections: Array.isArray(x.sections) ? x.sections : [],
  };
}
export const toPublicProfile = (d: DocumentSnapshot): PublicProfile => {
  const x = data(d);
  return { id: d.id, displayName: str(x.displayName), avatarUrl: str(x.avatarUrl), role: x.role ?? 'customer' };
};
export const toCategory = (d: DocumentSnapshot): Category => {
  const x = data(d);
  return { id: d.id, slug: str(x.slug) ?? d.id, name: str(x.name) ?? '', description: str(x.description), colorKey: str(x.colorKey), sortOrder: num(x.sortOrder), active: x.active !== false };
};
export const toSection = (d: DocumentSnapshot): Section => {
  const x = data(d);
  return { id: d.id, categoryId: str(x.categoryId) ?? '', name: str(x.name) ?? '', description: str(x.description), imageUrl: str(x.imageUrl), assignedStaffId: str(x.assignedStaffId), sortOrder: num(x.sortOrder), active: x.active !== false };
};
export function toProduct(d: DocumentSnapshot): Product {
  const x = data(d);
  const pricing: Pricing = x.pricing === 'packages' || x.pricing === 'perUnit' ? x.pricing : 'fixed';
  return {
    id: d.id, categoryId: str(x.categoryId) ?? '', sectionId: str(x.sectionId), name: str(x.name) ?? '', description: str(x.description),
    priceUsd: num(x.priceUsd), priceDzd: num(x.priceDzd), stock: numOrNull(x.stock), available: x.available !== false,
    images: Array.isArray(x.images) ? x.images.filter((i: unknown) => typeof i === 'string') : [], createdAt: iso(x.createdAt),
    pricing, unit: str(x.unit),
    packages: (Array.isArray(x.packages) ? x.packages : []).filter((p: DocumentData) => typeof p?.amount === 'number')
      .map((p: DocumentData) => ({ amount: p.amount, priceDzd: num(p.priceDzd), priceUsd: num(p.priceUsd) })),
    unitBase: num(x.unitBase, 1), minAmount: numOrNull(x.minAmount), maxAmount: numOrNull(x.maxAmount),
    inputLabel: str(x.inputLabel), sellerId: str(x.sellerId),
  };
}
export const toBanner = (d: DocumentSnapshot): Banner => {
  const x = data(d);
  return { id: d.id, title: str(x.title) ?? '', subtitle: str(x.subtitle), imageUrl: str(x.imageUrl), categorySlug: str(x.categorySlug), sortOrder: num(x.sortOrder), active: x.active !== false };
};
export const toP2p = (d: DocumentSnapshot): P2pAsset => {
  const x = data(d);
  return { id: d.id, code: str(x.code) ?? '', name: str(x.name) ?? '', network: str(x.network), buyPriceDzd: num(x.buyPriceDzd), sellPriceDzd: num(x.sellPriceDzd), minAmount: numOrNull(x.minAmount), maxAmount: numOrNull(x.maxAmount), active: x.active !== false, sortOrder: num(x.sortOrder), updatedAt: iso(x.updatedAt) };
};
export function toOrder(d: DocumentSnapshot): Order {
  const x = data(d);
  const items: OrderItem[] = (Array.isArray(x.items) ? x.items : []).map((m: DocumentData) => ({
    productId: str(m.productId), productName: str(m.productName) ?? '', imageUrl: str(m.imageUrl), quantity: num(m.quantity, 1),
    unitPriceUsd: num(m.unitPriceUsd), unitPriceDzd: num(m.unitPriceDzd), amount: numOrNull(m.amount), unit: str(m.unit), input: str(m.input),
  }));
  const st = x.status;
  return {
    id: d.id, reference: str(x.reference) ?? d.id, customerId: str(x.customerId) ?? '', staffId: str(x.staffId), sectionId: str(x.sectionId),
    status: st === 'paid' || st === 'delivered' || st === 'closed' ? st : 'open', totalUsd: num(x.totalUsd), totalDzd: num(x.totalDzd),
    note: str(x.note), createdAt: iso(x.createdAt) ?? '', updatedAt: iso(x.updatedAt), paidAt: iso(x.paidAt), deliveredAt: iso(x.deliveredAt),
    closedAt: iso(x.closedAt), items, commissionPct: numOrNull(x.commissionPct),
    paymentClaim: x.paymentClaim ? { method: str(x.paymentClaim.method) ?? '', at: iso(x.paymentClaim.at) ?? '' } : null,
  };
}
export const toConversation = (d: DocumentSnapshot): Conversation => {
  const x = data(d);
  return { id: d.id, customerId: str(x.customerId) ?? '', staffId: str(x.staffId), orderId: str(x.orderId), productId: str(x.productId), sectionId: str(x.sectionId), subject: str(x.subject), lastMessage: str(x.lastMessage), lastMessageAt: iso(x.lastMessageAt), lastSenderId: str(x.lastSenderId), createdAt: iso(x.createdAt) };
};
export const toMessage = (d: DocumentSnapshot): Message => {
  const x = data(d); const a = x.attachment;
  return {
    id: d.id, senderId: str(x.senderId) ?? '', body: str(x.body), createdAt: iso(x.createdAt) ?? new Date().toISOString(),
    attachment: a && typeof a.path === 'string' ? { path: a.path, type: a.type === 'pdf' ? 'pdf' : 'image', name: str(a.name) } : null,
    pending: d.metadata.hasPendingWrites,
  };
};

// ------------------------------------------------------------------ pricing (identical to the security rules)
export const isPackages = (p: Product) => p.pricing === 'packages' && p.packages.length > 0;
export const isPerUnit = (p: Product) => p.pricing === 'perUnit' && p.unitBase > 0;
export const unitLabel = (p: Product) => (p.unit && p.unit.trim()) || 'وحدة';
export const minUnits = (p: Product) => Math.max(1, p.minAmount ?? p.unitBase);
export const maxUnits = (p: Product) => Math.max(minUnits(p), p.maxAmount ?? p.unitBase * 100);
export const inStock = (p: Product) => p.available && (p.stock == null || p.stock > 0);

/** Unit prices [usd, dzd] for one line, computed exactly like firestore.rules (itemPriceOk). */
export function unitPrices(p: Product, packageIndex: number | null, amount: number | null): [number, number] | null {
  if (isPackages(p)) {
    const k = p.packages[packageIndex ?? -1];
    return k ? [k.priceUsd, k.priceDzd] : null;
  }
  if (isPerUnit(p)) {
    if (amount == null || !Number.isInteger(amount) || amount < minUnits(p) || amount > maxUnits(p)) return null;
    return [p.priceUsd * amount / p.unitBase, p.priceDzd * amount / p.unitBase];
  }
  return [p.priceUsd, p.priceDzd];
}

/** "Starting from" price shown on cards. */
export function fromPrice(p: Product): [number, number] {
  if (isPackages(p)) {
    const k = [...p.packages].sort((a, b) => a.priceUsd - b.priceUsd)[0];
    return [k.priceUsd, k.priceDzd];
  }
  if (isPerUnit(p)) return [p.priceUsd * minUnits(p) / p.unitBase, p.priceDzd * minUnits(p) / p.unitBase];
  return [p.priceUsd, p.priceDzd];
}
