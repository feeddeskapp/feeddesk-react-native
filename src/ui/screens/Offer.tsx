import { StyleSheet, View } from 'react-native';
import type { Offer } from '../../types';
import { useUi } from '../context';
import { OfferCard } from '../OfferCard';

export function OfferScreen({ offer }: { offer: Offer }) {
  const { client } = useUi();
  const dismiss = () => {
    void client.offers.dismissed(offer);
    client.navigator.close();
  };
  return (
    <View style={styles.root}>
      <OfferCard offer={offer} onHandled={() => client.navigator.close()} onDismiss={dismiss} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
});
