import type { Offer, OfferEventType } from '../types';
import type { OfferPresenter, PaywallOutcome } from './offer-presenter';
import type { RetentionApi } from './retention-api';

export type OfferTapHandler = (offeringId: string, offer: Offer) => void | Promise<void>;

export interface OfferServiceOptions {
  onOfferTapped?: OfferTapHandler;
  presenter?: OfferPresenter;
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
    if (o.onOfferTapped) {
      try {
        await o.onOfferTapped(offer.offeringId, offer);
      } catch {
        void 0;
      }
      result = 'callback';
    }
    if (o.presenter) {
      result = await o.presenter.present(offer.offeringId).catch((): PaywallOutcome => 'error');
      if (result === 'purchased') await this.report(offer, 'purchased');
    }
    return result;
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
  };
}
