import { useSyncExternalStore } from 'react';
import { collection, limit, onSnapshot, orderBy, query, where, type Unsubscribe } from 'firebase/firestore';
import { db } from './firebase';
import { toConversation, toOrder, STATUS_LABEL, type Conversation, type Order, type Role } from './models';
import { usd } from './format';

/**
 * In-app notifications derived live from the user's orders and conversations (no server writes them),
 * same as the Android app (data/NotificationRepository.kt). "Read" state is kept in this browser.
 */
export interface AppNotification { id: string; title: string; body?: string | null; conversationId?: string | null; orderId?: string | null; createdAt: string; read: boolean }

interface State { list: AppNotification[]; unread: number; unreadChats: number }
let state: State = { list: [], unread: 0, unreadChats: 0 };
const listeners = new Set<() => void>();
let subs: Unsubscribe[] = [];
let orders: Order[] = []; let convs: Conversation[] = [];
let uidNow: string | null = null; let roleNow: Role = 'customer';
let startedAt = '';
const shown = new Set<string>();
export let activeConversationId: string | null = null;
export const setActiveConversation = (id: string | null) => { activeConversationId = id; };

const seenKey = (u: string) => `medk_seen_${u}`;
const readKey = (u: string) => `medk_read_${u}`;
const readIds = (u: string): string[] => { try { return JSON.parse(localStorage.getItem(readKey(u)) ?? '[]'); } catch { return []; } };

function build(): AppNotification[] {
  const uid = uidNow!; const seen = localStorage.getItem(seenKey(uid)) ?? ''; const read = new Set(readIds(uid));
  const fromOrders: AppNotification[] = orders.flatMap((o) => {
    if (roleNow === 'customer') return o.status === 'open' ? [] : [{ id: `o-${o.id}-${o.status}`, title: `تحديث الطلب ${o.reference}`, body: `حالة طلبك الآن: ${STATUS_LABEL[o.status]}`, orderId: o.id, createdAt: o.updatedAt ?? o.createdAt, read: false }];
    return [{ id: `on-${o.id}`, title: roleNow === 'owner' ? 'طلب جديد في المتجر' : 'طلب جديد', body: `الطلب ${o.reference} — ${usd(o.totalUsd)}`, orderId: o.id, createdAt: o.createdAt, read: false }];
  });
  const fromChats: AppNotification[] = convs.filter((c) => c.lastMessage && c.lastSenderId && c.lastSenderId !== uid).map((c) => ({
    id: `c-${c.id}-${c.lastMessageAt}`, title: 'رسالة جديدة', body: c.lastMessage, conversationId: c.id, orderId: c.orderId, createdAt: c.lastMessageAt ?? '', read: false,
  }));
  return [...fromOrders, ...fromChats].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100)
    .map((n) => ({ ...n, read: n.createdAt <= seen || read.has(n.id) }));
}

function publish() {
  if (!uidNow) return;
  const list = build();
  state = { list, unread: list.filter((n) => !n.read).length, unreadChats: list.filter((n) => !n.read && n.conversationId).length };
  listeners.forEach((l) => l());
  // Browser notification while the tab is in the background (if the user allowed it).
  for (const n of list) {
    if (n.read || n.createdAt <= startedAt || shown.has(n.id)) continue;
    shown.add(n.id);
    if (n.conversationId && n.conversationId === activeConversationId && !document.hidden) continue;
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try {
        const x = new Notification(n.title, { body: n.body ?? undefined, icon: '/icon-192.png', tag: n.id });
        x.onclick = () => { window.focus(); location.href = n.conversationId ? `/chat/${n.conversationId}` : `/order/${n.orderId}`; };
      } catch { /* iOS without install */ }
    }
  }
}

export function startNotifications(uid: string, role: Role) {
  stopNotifications();
  uidNow = uid; roleNow = role; startedAt = new Date().toISOString();
  const o = collection(db, 'orders'); const c = collection(db, 'conversations');
  const oq = role === 'customer' ? query(o, where('customerId', '==', uid)) : role === 'staff' ? query(o, where('staffId', '==', uid)) : query(o);
  const cq = role === 'customer' ? query(c, where('customerId', '==', uid)) : role === 'staff' ? query(c, where('staffId', '==', uid)) : query(c);
  subs = [
    onSnapshot(query(oq, orderBy('createdAt', 'desc'), limit(50)), (s) => { orders = s.docs.map(toOrder); publish(); }, () => undefined),
    onSnapshot(query(cq, orderBy('lastMessageAt', 'desc'), limit(50)), (s) => { convs = s.docs.map(toConversation); publish(); }, () => undefined),
  ];
}
export function stopNotifications() {
  subs.forEach((u) => u()); subs = []; orders = []; convs = []; shown.clear(); uidNow = null;
  state = { list: [], unread: 0, unreadChats: 0 }; listeners.forEach((l) => l());
}
export function markAllRead() {
  if (!uidNow) return;
  localStorage.setItem(seenKey(uidNow), new Date().toISOString()); localStorage.setItem(readKey(uidNow), '[]'); publish();
}
export function markRead(id: string) {
  if (!uidNow) return;
  localStorage.setItem(readKey(uidNow), JSON.stringify([...readIds(uidNow), id].slice(-300))); publish();
}
/** Opening a conversation marks its notifications as read. */
export function markConversationRead(cid: string) {
  state.list.filter((n) => n.conversationId === cid && !n.read).forEach((n) => markRead(n.id));
}
export function useNotifications() {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => state);
}
