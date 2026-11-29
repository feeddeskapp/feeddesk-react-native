import { Translator } from '../src/i18n/translator';
import { offerButtonLabel } from '../src/retention/offer-label';
import type { OfferPresenter } from '../src/retention/offer-presenter';
import { OfferService, offerFromPayload } from '../src/retention/offer-service';
import type { RetentionApi } from '../src/retention/retention-api';
import { RestRetentionApi } from '../src/retention/retention-api';
import type { ApiClient } from '../src/api/client';
import { createRevenueCatPresenter, type PurchasesLike, type PurchasesPackageLike } from '../src/revenuecat';
import type { Offer, OfferEventType, OfferResult } from '../src/types';

const base: Offer = { offerId: 'o1', offeringId: 'credits', title: 'Song credit', message: '1 credit', impressionId: 'imp1', purchaseMode: 'direct', packageId: 'credit_1' };

const credit: PurchasesPackageLike = { identifier: 'credit_1', product: { priceString: '₺19,99' } };
const monthly: PurchasesPackageLike = { identifier: '$rc_monthly', product: { priceString: '₺99,99' } };

class FakePurchases implements PurchasesLike {
  bought: string[] = [];
  error: unknown = null;
  constructor(private readonly packages: PurchasesPackageLike[] | null) {}
  async getOfferings() {
    return { all: this.packages ? { credits: { identifier: 'credits', availablePackages: this.packages } } : {} };
  }
  async purchasePackage(pkg: PurchasesPackageLike) {
    if (this.error) throw this.error;
    this.bought.push(pkg.identifier);
    return { customerInfo: {} };
  }
}

const ui = { presentPaywall: jest.fn(async () => 'PURCHASED') };

function presenter(purchases: FakePurchases) {
  return createRevenueCatPresenter({ purchases, revenueCatUI: ui });
}

describe('offer parsing', () => {
  it('treats a missing or unknown purchase mode as paywall', () => {
    const legacy = { offeringId: 'winback', impressionId: 'imp1', title: 'T', message: 'M' };
    expect(offerFromPayload(legacy)).toMatchObject({ purchaseMode: 'paywall', packageId: null });
    expect(offerFromPayload({ ...legacy, purchaseMode: 'weird', packageId: '' })).toMatchObject({ purchaseMode: 'paywall', packageId: null });
    expect(offerFromPayload({ ...legacy, purchaseMode: 'direct', packageId: 'credit_1' })).toMatchObject({ purchaseMode: 'direct', packageId: 'credit_1' });
  });

  it('normalizes the survey answer offer', async () => {
    const api = { request: jest.fn(async () => ({ next: 'offer', offer: { offeringId: 'winback', impressionId: 'imp1', title: 'T', message: 'M' } })) } as unknown as ApiClient;
    const res = await new RestRetentionApi(api).answer('s1', 'too_expensive');
    expect(res.offer).toMatchObject({ offeringId: 'winback', purchaseMode: 'paywall', packageId: null });
  });
});

describe('RevenueCat direct purchase', () => {
  it('buys the package with the given identifier', async () => {
    const p = new FakePurchases([monthly, credit]);
    expect(await presenter(p).purchase!(base)).toBe('purchased');
    expect(p.bought).toEqual(['credit_1']);
    expect(ui.presentPaywall).not.toHaveBeenCalled();
  });

  it('falls back to the first package', async () => {
    const p = new FakePurchases([monthly, credit]);
    expect(await presenter(p).purchase!({ ...base, packageId: 'missing' })).toBe('purchased');
    expect(await presenter(p).purchase!({ ...base, packageId: null })).toBe('purchased');
    expect(p.bought).toEqual(['$rc_monthly', '$rc_monthly']);
  });

  it('is unavailable without a package or offering', async () => {
    expect(await presenter(new FakePurchases([])).purchase!(base)).toBe('unavailable');
    expect(await presenter(new FakePurchases(null)).purchase!(base)).toBe('unavailable');
  });

  it('maps cancellation and errors', async () => {
    const p = new FakePurchases([credit]);
    p.error = Object.assign(new Error('cancelled'), { userCancelled: true });
    expect(await presenter(p).purchase!(base)).toBe('cancelled');
    p.error = new Error('store down');
    expect(await presenter(p).purchase!(base)).toBe('error');
  });

  it('returns the store price of the package', async () => {
    expect(await presenter(new FakePurchases([monthly, credit])).price!(base)).toBe('₺19,99');
    expect(await presenter(new FakePurchases([])).price!(base)).toBeNull();
  });
});

class Events implements RetentionApi {
  events: OfferEventType[] = [];
  async pending() {
    return null;
  }
  async open() {}
  async answer() {
    return { next: 'thanks' as const, offer: null };
  }
  async offerEvent(_id: string, type: OfferEventType) {
    this.events.push(type);
  }
}

describe('OfferService with direct offers', () => {
  it('uses purchase for direct offers and present for paywall offers', async () => {
    const calls: string[] = [];
    const fake: OfferPresenter = {
      present: async (id) => (calls.push(`present:${id}`), 'cancelled'),
      purchase: async (o) => (calls.push(`purchase:${o.packageId}`), 'purchased'),
      price: async () => '$1.99',
    };
    const api = new Events();
    const service = new OfferService(api, () => ({ presenter: fake }));
    expect(await service.tapped(base)).toBe('purchased');
    expect(await service.tapped({ ...base, impressionId: 'imp2', purchaseMode: 'paywall' })).toBe('cancelled');
    expect(calls).toEqual(['purchase:credit_1', 'present:credits']);
    expect(api.events).toEqual(['tapped', 'purchased', 'tapped']);
    expect(await service.price(base)).toBe('$1.99');
    expect(await service.price({ ...base, purchaseMode: 'paywall' })).toBeNull();
  });

  it('falls back to present and no price for custom presenters', async () => {
    const service = new OfferService(new Events(), () => ({ presenter: { present: async () => 'purchased' } }));
    expect(await service.tapped(base)).toBe('purchased');
    expect(await service.price(base)).toBeNull();
  });

  it('passes the new fields to onOfferTapped', async () => {
    const seen: Offer[] = [];
    const service = new OfferService(new Events(), () => ({ onOfferTapped: (_id, o) => void seen.push(o) }));
    expect(await service.tapped(base)).toBe('callback');
    expect(seen[0]).toMatchObject({ purchaseMode: 'direct', packageId: 'credit_1' });
  });
});

describe('onOfferResult', () => {
  function recorder() {
    const seen: Array<[Offer, OfferResult]> = [];
    return { seen, listener: (o: Offer, r: OfferResult) => void seen.push([o, r]) };
  }

  it('forwards a presenter purchase with the offer', async () => {
    const { seen, listener } = recorder();
    const api = new Events();
    const service = new OfferService(api, () => ({ presenter: { present: async () => 'cancelled', purchase: async () => 'purchased' }, onOfferResult: listener }));
    await service.tapped(base);
    expect(seen).toEqual([[base, 'purchased']]);
    expect(api.events).toEqual(['tapped', 'purchased']);
  });

  it('maps presenter outcomes to cancelled and unavailable', async () => {
    const { seen, listener } = recorder();
    const outcomes = ['cancelled', 'restored', 'error', 'not_presented', 'unavailable'] as const;
    let i = 0;
    const service = new OfferService(new Events(), () => ({ presenter: { present: async () => outcomes[i++]! }, onOfferResult: listener }));
    for (const n of outcomes.keys()) await service.tapped({ ...base, impressionId: `imp${n}`, purchaseMode: 'paywall' });
    expect(seen.map(([, r]) => r)).toEqual(['cancelled', 'cancelled', 'unavailable', 'unavailable', 'unavailable']);
    const failing = new OfferService(new Events(), () => ({ presenter: { present: async () => Promise.reject(new Error('x')) }, onOfferResult: listener }));
    await failing.tapped(base);
    expect(seen[seen.length - 1]).toEqual([base, 'unavailable']);
  });

  it('forwards a result returned by onOfferTapped and reports purchased', async () => {
    const { seen, listener } = recorder();
    const api = new Events();
    const results: OfferResult[] = ['purchased', 'cancelled'];
    const service = new OfferService(api, () => ({ onOfferTapped: async () => results.shift(), onOfferResult: listener }));
    expect(await service.tapped(base)).toBe('callback');
    await service.tapped({ ...base, impressionId: 'imp2' });
    expect(seen).toEqual([
      [base, 'purchased'],
      [{ ...base, impressionId: 'imp2' }, 'cancelled'],
    ]);
    expect(api.events).toEqual(['tapped', 'purchased', 'tapped']);
  });

  it('stays silent when onOfferTapped returns nothing', async () => {
    const { seen, listener } = recorder();
    const service = new OfferService(new Events(), () => ({ onOfferTapped: () => undefined, onOfferResult: listener }));
    await service.tapped(base);
    expect(seen).toEqual([]);
  });

  it('reports unavailable when nothing handles the tap', async () => {
    const { seen, listener } = recorder();
    const service = new OfferService(new Events(), () => ({ onOfferResult: listener }));
    expect(await service.tapped(base)).toBe('unhandled');
    expect(seen).toEqual([[base, 'unavailable']]);
  });

  it('ignores a throwing listener', async () => {
    const api = new Events();
    const service = new OfferService(api, () => ({
      presenter: { present: async () => 'purchased' },
      onOfferResult: () => {
        throw new Error('boom');
      },
    }));
    expect(await service.tapped(base)).toBe('purchased');
    expect(api.events).toEqual(['tapped', 'purchased']);
  });
});

describe('offer button label', () => {
  const { t } = new Translator('tr');
  it('shows the price for direct offers once known', () => {
    expect(offerButtonLabel({ ...base, purchaseMode: 'paywall' }, '₺19,99', t)).toBe(t('offer.cta'));
    expect(offerButtonLabel(base, null, t)).toBe('Satın al');
    expect(offerButtonLabel(base, '₺19,99', t)).toBe('₺19,99 · Satın al');
  });
});
