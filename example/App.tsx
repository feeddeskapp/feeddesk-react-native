import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  FeedDesk,
  FeedDeskMarketingOptIn,
  FeedDeskProvider,
  FeedDeskSupportSection,
  accelerometerShake,
  expoDeviceInfo,
  useFeedDeskClient,
  useFeedDeskUnread,
  type TabId,
} from '@feeddesk/react-native';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import * as ImagePicker from 'expo-image-picker';
import { Accelerometer } from 'expo-sensors';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';
import * as Svg from 'react-native-svg';
import * as ViewShot from 'react-native-view-shot';

FeedDesk.init({
  publishableKey: process.env.EXPO_PUBLIC_FEEDDESK_KEY ?? '',
  apiUrl: process.env.EXPO_PUBLIC_FEEDDESK_API,
  storage: AsyncStorage,
  viewShot: ViewShot,
  svg: Svg,
  shake: accelerometerShake(Accelerometer),
  deviceInfo: expoDeviceInfo(Device, Application),
  captureConsole: true,
  pickAttachment: async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return null;
    return { uri: asset.uri, name: asset.fileName ?? 'image.jpg', type: asset.mimeType ?? 'image/jpeg' };
  },
  onOfferTapped: (offeringId) => Alert.alert('Offer tapped', `Present the RevenueCat paywall for offering "${offeringId}".`),
});

const TABS: Array<{ label: string; tab?: TabId }> = [
  { label: 'Feedback' },
  { label: 'Board', tab: 'board' },
  { label: 'Roadmap', tab: 'roadmap' },
  { label: 'Changelog', tab: 'changelog' },
];

function Action({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

function useEndUserId(): string | null {
  const client = useFeedDeskClient();
  const source = client?.session.endUserId;
  return useSyncExternalStore(
    source?.subscribe ?? (() => () => undefined),
    () => source?.value ?? null,
  );
}

function Home() {
  const dark = useColorScheme() === 'dark';
  const unread = useFeedDeskUnread();
  const endUserId = useEndUserId();
  const [link, setLink] = useState('feeddesk://changelog');
  const fg = dark ? '#F3F4F6' : '#111827';

  useEffect(() => {
    FeedDesk.setScreen('Home');
  }, []);

  return (
    <ScrollView style={{ backgroundColor: dark ? '#0B0D12' : '#F6F7F9' }} contentContainerStyle={styles.content}>
      <Text style={[styles.title, { color: fg }]}>FeedDesk React Native</Text>
      <Text style={{ color: fg }}>Shake the device or tap a button. Unread: {unread}</Text>
      <Text selectable style={[styles.mono, { color: fg }]}>
        endUserId: {endUserId ?? '—'}
      </Text>
      <View style={styles.grid}>
        {TABS.map((item) => (
          <Action key={item.label} label={item.label} onPress={() => FeedDesk.show(item.tab)} />
        ))}
        <Action label={`Chat${unread ? ` (${unread})` : ''}`} onPress={() => FeedDesk.openChat()} />
        <Action label="Report bug" onPress={() => FeedDesk.show('bug')} />
        <Action label="Roadmap only" onPress={() => FeedDesk.show('roadmap', { exclusive: true })} />
        <Action label="Chat + Feedback" onPress={() => FeedDesk.show({ tabs: ['chat', 'feedback'] })} />
      </View>
      <View style={styles.grid}>
        <Action label="Identify demo user" onPress={() => FeedDesk.identify('rn-demo-1', { email: 'rn-demo@feeddesk.local', name: 'RN Demo', plan: 'pro' })} />
        <Action label="Reset" onPress={() => void FeedDesk.reset()} />
        <Action
          label="Log + track"
          onPress={() => {
            FeedDesk.log('Checkout button tapped', 'info');
            FeedDesk.track('checkout_started', { items: 2 });
            console.warn('Example warning captured by FeedDesk');
          }}
        />
        <Action label="Go to Payment screen" onPress={() => FeedDesk.setScreen('PaymentScreen')} />
      </View>
      <Text style={[styles.label, { color: fg }]}>Deep link / notification</Text>
      <TextInput value={link} onChangeText={setLink} autoCapitalize="none" style={[styles.input, { color: fg, borderColor: dark ? '#343945' : '#DDE1E7' }]} />
      <View style={styles.grid}>
        <Action label="Open deep link" onPress={() => Alert.alert('handled', String(FeedDesk.handleDeepLink(link)))} />
        <Action label="Simulate FCM push" onPress={() => FeedDesk.handleNotification({ data: { feeddesk: JSON.stringify({ deepLink: link }) } })} />
      </View>
      <Text style={[styles.label, { color: fg }]}>Settings</Text>
      <FeedDeskSupportSection />
      <FeedDeskMarketingOptIn />
    </ScrollView>
  );
}

export default function App() {
  return (
    <FeedDeskProvider>
      <StatusBar style="auto" />
      <Home />
    </FeedDeskProvider>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingTop: 70, gap: 14 },
  title: { fontSize: 24, fontWeight: '700' },
  mono: { fontFamily: 'Menlo', fontSize: 12 },
  label: { fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  action: { backgroundColor: '#14213D', paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12 },
  pressed: { opacity: 0.8 },
  actionText: { color: '#FFFFFF', fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, minHeight: 44 },
});
