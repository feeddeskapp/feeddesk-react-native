export type PaywallOutcome = 'purchased' | 'restored' | 'cancelled' | 'not_presented' | 'error';

export interface OfferPresenter {
  present(offeringId: string): Promise<PaywallOutcome>;
}
