import type { Offer } from '../types';

export type PaywallOutcome = 'purchased' | 'restored' | 'cancelled' | 'not_presented' | 'unavailable' | 'error';

export interface OfferPresenter {
  present(offeringId: string): Promise<PaywallOutcome>;
  purchase?(offer: Offer): Promise<PaywallOutcome>;
  price?(offer: Offer): Promise<string | null>;
}
