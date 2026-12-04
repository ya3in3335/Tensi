/**
 * Integration test: the website's own write code (src/lib/data.ts) against the MED-K Firestore security rules,
 * on the Firestore emulator. Proves orders, chats, attachments and payment claims made from the web are accepted
 * exactly like the Android app's.
 *
 * Run (needs Java + the rules template from ya3in3335/M):
 *   RULES_TMPL=../M/firebase/firestore.rules.tmpl npx firebase emulators:exec --project demo-medk --only firestore "npx vitest run test/rules.web.test.ts"
 * Skipped automatically when no emulator is running.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, type Firestore } from 'firebase/firestore';

const holder: { db: Firestore | null; uid: string } = { db: null, uid: 'cust' };
vi.mock('../src/lib/firebase', () => ({
  get db() { return holder.db; },
  auth: { get currentUser() { return { uid: holder.uid, emailVerified: true, getIdToken: async () => 'x' }; } },
  ANDROID_APK_URL: '',
}));
// mediaUrl/prepareChatFile touch the DOM only for images; the PDF path is pure.
const data = await import('../src/lib/data');
const { lineKey } = await import('../src/lib/cart');

const HOST = process.env.FIRESTORE_EMULATOR_HOST;
const run = HOST ? describe : describe.skip;
const PROJECT = 'demo-medk';
let env: RulesTestEnvironment;

/** Seeds a document with explicit double values (what the Android app writes), bypassing the rules. */
async function seedRest(path: string, fields: Record<string, unknown>) {
  const r = await fetch(`http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, {
    method: 'PATCH', headers: { authorization: 'Bearer owner', 'content-type': 'application/json' }, body: JSON.stringify({ fields }),
  });
  if (!r.ok) throw new Error(await r.text());
}
const dbl = (v: number) => ({ doubleValue: v });
const s = (v: string | null) => (v == null ? { nullValue: null } : { stringValue: v });
const ts = { timestampValue: new Date().toISOString() };

run('web writes vs. security rules', () => {
  beforeAll(async () => {
    const owners = "['owner@t.dev']";
    const rules = readFileSync(process.env.RULES_TMPL ?? '../M/firebase/firestore.rules.tmpl', 'utf8').replace('__OWNER_EMAILS__', owners);
    const [host, port] = HOST!.split(':');
    env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { rules, host, port: Number(port) } });
  });
  afterAll(async () => { await env?.cleanup(); });
  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore();
      const P = { manageProducts: false, updateOrders: true, manageP2p: false, viewStats: false };
      await setDoc(doc(db, 'users/cust'), { email: 'cust@t.dev', fullName: 'Cust', avatarUrl: null, role: 'customer', active: true, perms: P, sections: [] });
      await setDoc(doc(db, 'users/st1'), { email: 'st1@t.dev', fullName: 'Seller', avatarUrl: null, role: 'staff', active: true, perms: P, sections: ['s_ff'] });
      await setDoc(doc(db, 'categories/gaming'), { slug: 'gaming', name: 'شحن الألعاب', sortOrder: 1, active: true });
      await setDoc(doc(db, 'sections/s_ff'), { categoryId: 'gaming', name: 'Free Fire', assignedStaffId: 'st1', sortOrder: 1, active: true });
      await setDoc(doc(db, 'paymentMethods/st1'), { methods: [{ type: 'ccp', title: 'CCP', account: '123', holder: null, note: null }], updatedAt: new Date() });
    });
    const common = { categoryId: s('gaming'), sectionId: s('s_ff'), sellerId: s('st1'), available: { booleanValue: true }, images: { arrayValue: {} }, createdAt: ts, updatedAt: ts, description: s(null) };
    // fixed price with stock, doubles as written by Kotlin
    await seedRest('products/fixed', { ...common, name: s('Netflix 1 شهر'), priceUsd: dbl(5), priceDzd: dbl(1300), stock: { integerValue: '3' } });
    // packages + player ID
    await seedRest('products/pkg', { ...common, name: s('جواهر Free Fire'), pricing: s('packages'), unit: s('جوهرة'), inputLabel: s('ID اللاعب'),
      priceUsd: dbl(1), priceDzd: dbl(250), packages: { arrayValue: { values: [
        { mapValue: { fields: { amount: { integerValue: '100' }, priceDzd: dbl(250), priceUsd: dbl(1) } } },
        { mapValue: { fields: { amount: { integerValue: '310' }, priceDzd: dbl(750), priceUsd: dbl(3.1) } } },
      ] } } });
    // per unit
    await seedRest('products/per', { ...common, name: s('شدات PUBG'), pricing: s('perUnit'), unit: s('شدة'), priceUsd: dbl(1.2), priceDzd: dbl(250),
      unitBase: { integerValue: '100' }, minAmount: { integerValue: '60' }, maxAmount: { integerValue: '10000' } });
    holder.uid = 'cust';
    holder.db = env.authenticatedContext('cust', { email: 'cust@t.dev', email_verified: true }).firestore() as unknown as Firestore;
  });

  it('checkout: fixed (with stock), packages and per-unit lines become orders + chats', async () => {
    const lines = [
      { productId: 'fixed', name: 'Netflix', priceUsd: 5, priceDzd: 1300, quantity: 2 },
      { productId: 'pkg', name: 'FF', priceUsd: 3.1, priceDzd: 750, quantity: 1, packageIndex: 1, amount: 310, unit: 'جوهرة', input: '123456789', inputLabel: 'ID اللاعب' },
      { productId: 'per', name: 'PUBG', priceUsd: 0, priceDzd: 0, quantity: 1, amount: 325, unit: 'شدة' },
    ];
    const r = await data.checkout(lines, 'شكراً', lineKey);
    expect(r.failed).toEqual([]);
    expect(r.created).toHaveLength(3);
    const p = await getDoc(doc(holder.db!, 'products/fixed'));
    expect(p.get('stock')).toBe(1);
    const o = await data.order(r.created[2].orderId);
    expect(o.totalDzd).toBeCloseTo(812.5);
    expect(o.staffId).toBe('st1');
  });

  it('missing player ID is refused before writing', async () => {
    const r = await data.checkout([{ productId: 'pkg', name: 'FF', priceUsd: 1, priceDzd: 250, quantity: 1, packageIndex: 0, amount: 100 }], null, lineKey);
    expect(r.created).toHaveLength(0);
    expect(String((r.lastError as Error).message)).toContain('input_required');
  });

  it('chat with seller, PDF receipt in the order chat and payment claim', async () => {
    const cid = await data.startConversation('fixed', null, 'استفسار');
    expect(await data.startConversation('fixed', null, 'استفسار')).toBe(cid); // reused
    await data.sendMessage(cid, 'مرحبا');
    const r = await data.checkout([{ productId: 'fixed', name: 'N', priceUsd: 5, priceDzd: 1300, quantity: 1 }], null, lineKey);
    const { orderId, conversationId } = r.created[0];
    const o = await data.order(orderId);
    expect(await data.paymentMethods(o)).toHaveLength(1);
    const pdf = new File([new Uint8Array([37, 80, 68, 70, 45, 49])], 'wasl.pdf', { type: 'application/pdf' });
    await data.sendMessage(conversationId, '💵 وصل الدفع', await data.prepareChatFile(pdf));
    await data.claimPayment(orderId, 'CCP');
    expect((await data.order(orderId)).paymentClaim?.method).toBe('CCP');
    expect(await data.conversationForOrder(o, 'cust', 'customer')).toBe(conversationId);
  });

  it('a tampered price is rejected by the rules (proves the rules are active)', async () => {
    const { writeBatch, collection, serverTimestamp } = await import('firebase/firestore');
    const b = writeBatch(holder.db!);
    b.set(doc(collection(holder.db!, 'orders')), { reference: 'MK-ABCDEFGH', customerId: 'cust', staffId: 'st1', sectionId: 's_ff', status: 'open',
      totalUsd: 0.01, totalDzd: 1, note: null, items: [{ productId: 'fixed', productName: 'Netflix 1 شهر', imageUrl: null, quantity: 1, unitPriceUsd: 0.01, unitPriceDzd: 1 }],
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(), paidAt: null, deliveredAt: null, closedAt: null });
    await expect(b.commit()).rejects.toThrow();
  });

  it('seller confirms payment from the web (commission stamped)', async () => {
    const r = await data.checkout([{ productId: 'fixed', name: 'N', priceUsd: 5, priceDzd: 1300, quantity: 1 }], null, lineKey);
    holder.uid = 'st1';
    holder.db = env.authenticatedContext('st1', { email: 'st1@t.dev', email_verified: true }).firestore() as unknown as Firestore;
    const o = await data.order(r.created[0].orderId);
    await data.updateStatus(o, 'paid');
    expect((await data.order(o.id)).status).toBe('paid');
  });
});
