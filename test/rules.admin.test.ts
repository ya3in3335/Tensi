/**
 * Integration test: the website's seller / owner writes (src/lib/admin.ts) against the MED-K security rules.
 * Run like test/rules.web.test.ts (Firestore emulator). Skipped without an emulator.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, type Firestore } from 'firebase/firestore';

const holder: { db: Firestore | null; uid: string } = { db: null, uid: 'owner' };
vi.mock('../src/lib/firebase', () => ({
  get db() { return holder.db; },
  auth: { get currentUser() { return { uid: holder.uid, emailVerified: true, getIdToken: async () => 'x' }; } },
  ANDROID_APK_URL: '',
}));
const A = await import('../src/lib/admin');
const data = await import('../src/lib/data');
const { lineKey } = await import('../src/lib/cart');

const HOST = process.env.FIRESTORE_EMULATOR_HOST;
const run = HOST ? describe : describe.skip;
let env: RulesTestEnvironment;
const P = { manageProducts: false, updateOrders: true, manageP2p: false, viewStats: false };
const as = (id: string) => { holder.uid = id; holder.db = env.authenticatedContext(id, { email: `${id}@t.dev`, email_verified: true }).firestore() as unknown as Firestore; };
const prof = (id: string, role: string, perms = P, sections: string[] = []) => ({ id, role, active: true, perms, sections, email: `${id}@t.dev` } as never);
const input = (o = {}) => ({ categoryId: 'gaming', sectionId: 's_ff', name: 'جواهر', description: null, priceUsd: 1, priceDzd: 250, stock: null, available: true,
  images: [], pricing: 'packages' as const, unit: 'جوهرة', packages: [{ amount: 100, priceDzd: 250, priceUsd: 1 }], unitBase: 1, minAmount: null, maxAmount: null,
  inputLabel: 'ID اللاعب', sellerId: null, ...o });

run('workspace writes vs. security rules', () => {
  beforeAll(async () => {
    const rules = readFileSync(process.env.RULES_TMPL ?? '../M/firebase/firestore.rules.tmpl', 'utf8').replace('__OWNER_EMAILS__', "['owner@t.dev']");
    const [host, port] = HOST!.split(':');
    env = await initializeTestEnvironment({ projectId: 'demo-medk', firestore: { rules, host, port: Number(port) } });
  });
  afterAll(async () => { await env?.cleanup(); });
  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore();
      const u = (id: string, role: string, perms = P, sections: string[] = []) => setDoc(doc(db, `users/${id}`), { email: `${id}@t.dev`, fullName: id, avatarUrl: null, role, active: true, perms, sections });
      await u('owner', 'owner', { manageProducts: true, updateOrders: true, manageP2p: true, viewStats: true });
      await u('st1', 'staff', { ...P, manageProducts: true, manageP2p: true, viewStats: true }, ['s_ff']);
      await u('cust', 'customer');
      await setDoc(doc(db, 'categories/gaming'), { slug: 'gaming', name: 'شحن الألعاب', sortOrder: 1, active: true });
      await setDoc(doc(db, 'sections/s_ff'), { categoryId: 'gaming', name: 'Free Fire', assignedStaffId: 'st1', sortOrder: 1, active: true });
      await setDoc(doc(db, 'sections/s_pubg'), { categoryId: 'gaming', name: 'PUBG', assignedStaffId: null, sortOrder: 2, active: true });
    });
  });

  it('seller: create / edit / delete his product, not outside his sections', async () => {
    as('st1'); const me = prof('st1', 'staff', { ...P, manageProducts: true }, ['s_ff']);
    await A.saveProduct(null, input(), me);
    const mine = await A.managedProducts(me);
    expect(mine).toHaveLength(1);
    expect(mine[0].sellerId).toBe('st1');
    await A.saveProduct(mine[0].id, input({ name: 'جواهر 2', available: false }), me);
    expect((await A.productForEdit(mine[0].id)).name).toBe('جواهر 2');
    await expect(A.saveProduct(null, input({ sectionId: 's_pubg' }), me)).rejects.toThrow();
    await A.deleteProduct(mine[0].id);
  });

  it('seller: payment methods, P2P prices, stats, commission summary', async () => {
    as('st1'); const me = prof('st1', 'staff', { ...P, viewStats: true });
    await A.saveMethods('st1', [{ type: 'ccp', title: 'CCP', account: '0000', holder: 'X', note: null }]);
    expect(await A.methodsOf('st1')).toHaveLength(1);
    await expect(A.saveMethods('store', [])).rejects.toThrow();
    await A.saveP2p(null, { code: 'usdt', name: 'Tether', network: 'TRC20', buyPriceDzd: 250, sellPriceDzd: 240, minAmount: 10, maxAmount: null, active: true });
    expect((await A.allP2p())[0].code).toBe('USDT');
    const st = await A.stats(me);
    expect(st.total).toBe(0);
    expect((await A.commissionSummary('st1')).confirmed).toBe(0);
  });

  it('owner: sections, banners, categories, commission %, store methods, invites, roles, settlements', async () => {
    as('owner'); const me = prof('owner', 'owner');
    await A.saveSection(null, { categoryId: 'gaming', name: 'Roblox', description: null, imageUrl: null, assignedStaffId: 'st1', sortOrder: 3, active: true });
    await A.updateCategory('gaming', { name: 'شحن الألعاب', description: 'x', sortOrder: 1, active: true });
    await A.saveBanner(null, { title: 'عرض', subtitle: null, imageUrl: null, categorySlug: 'gaming', sortOrder: 1, active: true });
    expect(await A.allBanners()).toHaveLength(1);
    await A.saveCommissionPct(5);
    expect(await A.commissionPct()).toBe(5);
    await A.saveMethods('store', [{ type: 'baridimob', title: 'بريدي موب', account: '0079', holder: null, note: null }]);
    await A.invite('New@T.dev', 'جديد', { ...P, manageProducts: true }, ['s_pubg']);
    expect((await A.invites())[0].email).toBe('new@t.dev');
    await A.setPermissions('st1', { ...P, manageProducts: true }, ['s_ff', 's_pubg']);
    await A.setUserActive('cust', false);
    await A.setUserActive('cust', true);
    await A.setRole('cust', 'staff');
    expect((await A.userProfile('cust')).role).toBe('staff');
    await A.addSettlement('st1', 1000, 0, 'دفعة');
    expect(await A.settlements('st1')).toHaveLength(1);
    expect((await A.customers()).length).toBe(0);
    expect((await A.staffList()).length).toBe(3);
    await A.saveProduct(null, input({ sectionId: null, sellerId: null, pricing: 'fixed', packages: [], unit: null, inputLabel: null }), me);
    expect((await A.stats(me)).products).toBe(1);
  });

  it('owner assigns an order and its chat to a seller', async () => {
    as('owner');
    await A.saveProduct(null, input({ sectionId: 's_pubg', sellerId: null, pricing: 'fixed', packages: [], inputLabel: null, unit: null }), prof('owner', 'owner'));
    const pid = (await A.managedProducts(prof('owner', 'owner')))[0].id;
    as('cust');
    const r = await data.checkout([{ productId: pid, name: 'x', priceUsd: 1, priceDzd: 250, quantity: 1 }], null, lineKey);
    expect(r.created).toHaveLength(1);
    as('owner');
    await A.assignStaff(r.created[0].orderId, 'st1');
    expect((await getDoc(doc(holder.db!, 'conversations', r.created[0].conversationId))).get('staffId')).toBe('st1');
    as('st1');
    await data.updateStatus(await data.order(r.created[0].orderId), 'paid');
    expect((await data.order(r.created[0].orderId)).commissionPct).toBe(0);
  });

  it('a customer cannot use owner actions', async () => {
    as('cust');
    await expect(A.saveCommissionPct(0)).rejects.toThrow();
    await expect(A.setRole('cust', 'staff')).rejects.toThrow();
    await expect(A.saveBanner(null, { title: 'x', subtitle: null, imageUrl: null, categorySlug: null, sortOrder: 1, active: true })).rejects.toThrow();
  });
});
