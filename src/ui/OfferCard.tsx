import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { offerButtonLabel } from '../retention/offer-label';
import type { Offer } from '../types';
import { useUi } from './context';
import { Button, Txt } from './primitives';

export function OfferCard(props: { offer: Offer; onTap?: () => Promise<unknown> | void; onDismiss?: () => void; onHandled?: () => void; trackShown?: boolean }) {
  const { client, t, theme, dir } = useUi();
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [price, setPrice] = useState<string | null>(null);
  const { offer, trackShown = true } = props;

  useEffect(() => {
    setPrice(null);
    if (offer.purchaseMode !== 'direct') return;
    let active = true;
    void client.offers.price(offer).then((p) => {
      if (active) setPrice(p);
    });
    return () => {
      active = false;
    };
  }, [client, offer]);

  useEffect(() => {
    if (trackShown) void client.offers.shown(offer);
  }, [client, offer, trackShown]);

  const tap = async () => {
    setBusy(true);
    setUnavailable(false);
    try {
      if (props.onTap) await props.onTap();
      else {
        const result = await client.offers.tapped(offer);
        if (result === 'unhandled' || result === 'error' || result === 'not_presented' || result === 'unavailable') setUnavailable(true);
        else props.onHandled?.();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View accessible={false} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.brand, borderRadius: theme.radius(16) }]}>
      <View style={[styles.badge, { backgroundColor: theme.accent, borderRadius: theme.radius(8), alignSelf: dir.start }]}>
        <Txt variant="label" color="#FFFFFF">
          {t('offer.badge')}
        </Txt>
      </View>
      {offer.title ? <Txt variant="title">{offer.title}</Txt> : null}
      {offer.message ? <Txt muted>{offer.message}</Txt> : null}
      <Button label={offerButtonLabel(offer, price, t)} onPress={() => void tap()} loading={busy} />
      {props.onDismiss ? <Button kind="ghost" label={t('offer.dismiss')} onPress={props.onDismiss} /> : null}
      {unavailable ? (
        <Txt variant="caption" color={theme.danger}>
          {t('offer.unavailable')}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5, padding: 16, gap: 10 },
  badge: { paddingHorizontal: 8, paddingVertical: 3 },
});
