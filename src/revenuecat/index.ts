import type { OfferPresenter, PaywallOutcome } from '../retention/offer-presenter';

export interface PurchasesLike {
  getOfferings(): Promise<{ all?: Record<string, unknown>; current?: unknown }>;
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

export function createRevenueCatPresenter(options: { purchases: ModuleOf<PurchasesLike>; revenueCatUI: ModuleOf<RevenueCatUILike>; displayCloseButton?: boolean }): OfferPresenter {
  const purchases = unwrap(options.purchases);
  const ui = unwrap(options.revenueCatUI);
  return {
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
