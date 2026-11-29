import type { Offer, OfferEventType, OfferResult } from '../types';
import type { OfferPresenter, PaywallOutcome } from './offer-presenter';
import type { RetentionApi } from './retention-api';

export type OfferTapHandler = (offeringId: string, offer: Offer) => void | OfferResult | Promise<void | OfferResult>;

export type OfferResultHandler = (offer: Offer, result: OfferResult) => void;

export interface OfferServiceOptions {
  onOfferTapped?: OfferTapHandler;
  onOfferResult?: OfferResultHandler;
  presenter?: OfferPresenter;
}

const OFFER_RESULTS: readonly OfferResult[] = ['purchased', 'cancelled', 'unavailable'];

function asOfferResult(value: unknown): OfferResult | null {
  return OFFER_RESULTS.includes(value as OfferResult) ? (value as OfferResult) : null;
}

function resultOf(outcome: PaywallOutcome): OfferResult {
  if (outcome === 'purchased') return 'purchased';
  if (outcome === 'cancelled' || outcome === 'restored') return 'cancelled';
  return 'unavailable';
}

export class OfferService {
  private readonly reported = new Set<string>();

  constructor(
    private readonly api: RetentionApi,
    private readonly options: () => OfferServiceOptions,
  ) {}

  private report(offer: Offer, type: OfferEventType): Promise<void> {
    const key = `${offer.impressionId}:${type}`;
    if (this.reported.has(key)) return Promise.resolve();
    this.reported.add(key);
    return this.api.offerEvent(offer.impressionId, type).catch(() => {
      this.reported.delete(key);
    });
  }

  shown(offer: Offer): Promise<void> {
    return this.report(offer, 'shown');
  }

  dismissed(offer: Offer): Promise<void> {
    return this.report(offer, 'dismissed');
  }

  get canHandle(): boolean {
    const o = this.options();
    return Boolean(o.onOfferTapped || o.presenter);
  }

  async tapped(offer: Offer): Promise<PaywallOutcome | 'callback' | 'unhandled'> {
    await this.report(offer, 'tapped');
    const o = this.options();
    let result: PaywallOutcome | 'callback' | 'unhandled' = 'unhandled';
    let outcome: OfferResult | null = 'unavailable';
    if (o.onOfferTapped) {
      try {
        outcome = asOfferResult(await o.onOfferTapped(offer.offeringId, offer));
      } catch {
        outcome = null;
      }
      result = 'callback';
    }
    if (o.presenter) {
      result = await this.open(o.presenter, offer).catch((): PaywallOutcome => 'error');
      outcome = resultOf(result);
    }
    if (outcome === 'purchased') await this.report(offer, 'purchased');
    if (outcome) this.notify(o.onOfferResult, offer, outcome);
    return result;
  }

  private notify(listener: OfferResultHandler | undefined, offer: Offer, result: OfferResult): void {
    if (!listener) return;
    try {
      listener(offer, result);
    } catch {
      void 0;
    }
  }

  private open(presenter: OfferPresenter, offer: Offer): Promise<PaywallOutcome> {
    if (offer.purchaseMode === 'direct' && presenter.purchase) return presenter.purchase(offer);
    return presenter.present(offer.offeringId);
  }

  async price(offer: Offer): Promise<string | null> {
    const presenter = this.options().presenter;
    if (offer.purchaseMode !== 'direct' || !presenter?.price) return null;
    try {
      const price = await presenter.price(offer);
      return typeof price === 'string' && price ? price : null;
    } catch {
      return null;
    }
  }
}

export function offerFromPayload(payload: Record<string, unknown> | null | undefined, offerId?: string | null): Offer | null {
  if (!payload) return null;
  const offeringId = payload.offeringId;
  const impressionId = payload.impressionId;
  if (typeof offeringId !== 'string' || !offeringId || typeof impressionId !== 'string' || !impressionId) return null;
  const id = typeof payload.offerId === 'string' ? payload.offerId : (offerId ?? undefined);
  return {
    ...(id ? { offerId: id } : {}),
    offeringId,
    impressionId,
    title: typeof payload.title === 'string' ? payload.title : '',
    message: typeof payload.message === 'string' ? payload.message : '',
    purchaseMode: payload.purchaseMode === 'direct' ? 'direct' : 'paywall',
    packageId: typeof payload.packageId === 'string' && payload.packageId ? payload.packageId : null,
  };
}
