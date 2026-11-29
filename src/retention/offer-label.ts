import type { Translate } from '../i18n/translator';
import type { Offer } from '../types';

export function offerButtonLabel(offer: Offer, price: string | null, t: Translate): string {
  if (offer.purchaseMode !== 'direct') return t('offer.cta');
  return price ? t('offer.buyPrice', { price }) : t('offer.buy');
}
