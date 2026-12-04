import { useSyncExternalStore } from 'react';
import { isPackages, isPerUnit, unitPrices, type Product } from './models';

/** Shopping cart kept in the browser (prices are re-checked by the security rules at checkout). */
export interface CartLine {
  productId: string; name: string; image?: string | null; priceUsd: number; priceDzd: number; quantity: number;
  sectionId?: string | null; amount?: number | null; packageIndex?: number | null; unit?: string | null;
  input?: string | null; inputLabel?: string | null;
}
export const lineKey = (l: CartLine) => `${l.productId}|${l.packageIndex ?? ''}|${l.amount ?? ''}|${l.input ?? ''}`;

const KEY = 'medk_cart';
const listeners = new Set<() => void>();
let cache: CartLine[] = read();

function read(): CartLine[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function write(list: CartLine[]) {
  cache = list;
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private mode */ }
  listeners.forEach((l) => l());
}
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) { cache = read(); listeners.forEach((l) => l()); } });

export function useCart() {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => cache);
}
export const cartCount = (l: CartLine[]) => l.reduce((s, x) => s + x.quantity, 0);

export function addToCart(p: Product, quantity: number, packageIndex: number | null = null, amount: number | null = null, input: string | null = null): boolean {
  const prices = unitPrices(p, packageIndex, amount);
  if (!prices) return false;
  const units = isPackages(p) ? p.packages[packageIndex!].amount : isPerUnit(p) ? amount : null;
  const max = p.stock ?? 99;
  const q = isPerUnit(p) ? 1 : Math.min(Math.max(1, quantity), max);
  const line: CartLine = {
    productId: p.id, name: p.name, image: p.images[0] ?? null, priceUsd: prices[0], priceDzd: prices[1], quantity: q, sectionId: p.sectionId,
    amount: units, packageIndex: isPackages(p) ? packageIndex : null, unit: units != null ? p.unit : null,
    input: input?.trim().slice(0, 100) || null, inputLabel: p.inputLabel,
  };
  const list = [...cache];
  const i = list.findIndex((l) => lineKey(l) === lineKey(line));
  if (i < 0) list.push(line);
  else if (isPerUnit(p)) list[i] = line;
  else list[i] = { ...list[i], quantity: Math.min(list[i].quantity + q, max), priceUsd: prices[0], priceDzd: prices[1], name: p.name, image: line.image };
  write(list);
  return true;
}
export function setQuantity(key: string, q: number) {
  const list = [...cache]; const i = list.findIndex((l) => lineKey(l) === key);
  if (i < 0) return;
  if (q <= 0) list.splice(i, 1);
  else if (list[i].amount == null || list[i].packageIndex != null) list[i] = { ...list[i], quantity: Math.min(q, 99) };
  write(list);
}
export const removeLines = (keys: string[]) => write(cache.filter((l) => !keys.includes(lineKey(l))));
export const clearCart = () => write([]);
