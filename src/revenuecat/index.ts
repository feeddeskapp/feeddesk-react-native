import type { OfferPresenter, PaywallOutcome } from '../retention/offer-presenter';
import type { Offer } from '../types';

export interface PurchasesPackageLike {
  identifier: string;
  product?: { priceString?: string };
}

export interface PurchasesLike {
  getOfferings(): Promise<{ all?: Record<string, unknown>; current?: unknown }>;
  purchasePackage?(pkg: PurchasesPackageLike): Promise<unknown>;
}

export interface RevenueCatUILike {
  presentPaywall(options: { offering?: unknown; displayCloseButton?: boolean }): Promise<unknown>;
}

type ModuleOf<T> = T | { default: T };

function unwrap<T>(module: ModuleOf<T>): T {
  const m = module as { default?: T };
  return m && typeof m === 'object' && m.default ? m.default : (module as T);
}

export function mapPaywallResult(result: unknown): PaywallOutcome {
  switch (String(result).toUpperCase()) {
    case 'PURCHASED':
      return 'purchased';
    case 'RESTORED':
      return 'restored';
    case 'CANCELLED':
      return 'cancelled';
    case 'NOT_PRESENTED':
      return 'not_presented';
    default:
      return 'error';
  }
}

export function pickPackage(offering: unknown, packageId: string | null): PurchasesPackageLike | null {
  const list = (offering as { availablePackages?: unknown } | null | undefined)?.availablePackages;
  if (!Array.isArray(list) || !list.length) return null;
  const packages = list as PurchasesPackageLike[];
  return (packageId ? packages.find((p) => p?.identifier === packageId) : undefined) ?? packages[0] ?? null;
}

function isUserCancelled(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { userCancelled?: unknown }).userCancelled);
}

export function createRevenueCatPresenter(options: { purchases: ModuleOf<PurchasesLike>; revenueCatUI: ModuleOf<RevenueCatUILike>; displayCloseButton?: boolean }): OfferPresenter {
  const purchases = unwrap(options.purchases);
  const ui = unwrap(options.revenueCatUI);
  const packageFor = async (offer: Offer): Promise<PurchasesPackageLike | null> => {
    const offerings = await purchases.getOfferings();
    return pickPackage(offerings?.all?.[offer.offeringId], offer.packageId);
  };
  return {
    async purchase(offer: Offer): Promise<PaywallOutcome> {
      try {
        const pkg = await packageFor(offer);
        if (!pkg || !purchases.purchasePackage) return 'unavailable';
        await purchases.purchasePackage(pkg);
        return 'purchased';
      } catch (error) {
        return isUserCancelled(error) ? 'cancelled' : 'error';
      }
    },
    async price(offer: Offer): Promise<string | null> {
      try {
        const price = (await packageFor(offer))?.product?.priceString;
        return typeof price === 'string' && price ? price : null;
      } catch {
        return null;
      }
    },
    async present(offeringId: string): Promise<PaywallOutcome> {
      try {
        const offerings = await purchases.getOfferings();
        const offering = offerings?.all?.[offeringId];
        if (!offering) return 'not_presented';
        const result = await ui.presentPaywall({ offering, displayCloseButton: options.displayCloseButton ?? true });
        return mapPaywallResult(result);
      } catch {
        return 'error';
      }
    },
  };
}

export type { OfferPresenter, PaywallOutcome };
