import { describe, expect, it } from 'vitest';
import { fromPrice, unitPrices, type Product } from '../src/lib/models';

const base: Product = { id: 'p', categoryId: 'gaming', name: 'x', priceUsd: 1.2, priceDzd: 250, stock: null, available: true, images: [],
  pricing: 'fixed', packages: [], unitBase: 1 };

describe('pricing (same formulas as firestore.rules)', () => {
  it('fixed', () => expect(unitPrices(base, null, null)).toEqual([1.2, 250]));
  it('packages', () => {
    const p = { ...base, pricing: 'packages' as const, packages: [{ amount: 310, priceDzd: 750, priceUsd: 3.1 }, { amount: 100, priceDzd: 250, priceUsd: 1 }] };
    expect(unitPrices(p, 0, null)).toEqual([3.1, 750]);
    expect(unitPrices(p, null, null)).toBeNull();
    expect(fromPrice(p)).toEqual([1, 250]);
  });
  it('per unit with limits', () => {
    const p = { ...base, pricing: 'perUnit' as const, unitBase: 100, minAmount: 60, maxAmount: 10000 };
    expect(unitPrices(p, null, 325)).toEqual([1.2 * 325 / 100, 250 * 325 / 100]);
    expect(unitPrices(p, null, 10)).toBeNull();
    expect(unitPrices(p, null, 20000)).toBeNull();
  });
});
