# @feeddesk/react-native

In-app feedback (bug / feature / rating), screenshots with annotation, feature board, roadmap, changelog, live chat, push deep links and subscription retention (cancellation survey + offer) for React Native and Expo.

## Install

```sh
npm install @feeddesk/react-native
# recommended optional peers (all work in Expo Go)
npx expo install @react-native-async-storage/async-storage react-native-view-shot react-native-svg expo-sensors
```

| Optional peer | Enables | Without it |
|---|---|---|
| `@react-native-async-storage/async-storage` | persistent anonymous id + session | in-memory (new anonymous user per launch) |
| `react-native-view-shot` | screenshots | no screenshot button |
| `react-native-svg` (+ view-shot) | draw / arrow / text / blur annotation | screenshot attached as is |
| `expo-sensors` or `react-native-shake` | shake to open | open from code only |
| `react-native-device-info` or `expo-device` + `expo-application` | device model, app version | `Platform` values + `appVersion` from config |
| `react-native-purchases` + `react-native-purchases-ui` | paywall for retention offers | `onOfferTapped` callback |

Optional modules are passed in explicitly, so bundlers never need to resolve a package you did not install.

## Setup (3 lines)

```tsx
import { FeedDesk, FeedDeskProvider } from '@feeddesk/react-native';

FeedDesk.init({ publishableKey: 'pk_live_...' });
export default () => <FeedDeskProvider><App /></FeedDeskProvider>;
```

Full options:

```ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ViewShot from 'react-native-view-shot';
import * as Svg from 'react-native-svg';
import { Accelerometer } from 'expo-sensors';
import { accelerometerShake } from '@feeddesk/react-native';

FeedDesk.init({
  publishableKey: 'pk_live_...',
  apiUrl: 'https://api.feeddesk.app',
  language: 'tr',                 // default: device language
  theme: 'auto',                  // light | dark | auto
  brandColor: '#14213D',
  storage: AsyncStorage,
  viewShot: ViewShot,
  svg: Svg,
  shake: accelerometerShake(Accelerometer),
  captureConsole: true,           // opt-in console capture (last 50)
  pickAttachment: async () => ({ uri, name, type }), // chat attachments
  onOfferTapped: (offeringId) => {},
});
```

`init` only stores the configuration; identify and network work run in the background after the provider mounts.

## API

```ts
FeedDesk.identify('user-42', { email, name, revenueCatAppUserId, plan: 'pro' });
FeedDesk.reset();
FeedDesk.log('message', 'warn');
FeedDesk.track('checkout_started', { items: 2 });
FeedDesk.setScreen('PaymentScreen');          // or call from your navigation state listener
FeedDesk.show();                              // or 'bug' | 'feature' | 'general' | 'board' | 'roadmap' | 'changelog' | 'chat'
FeedDesk.show('roadmap', { exclusive: true }); // only the roadmap tab, no tab bar
FeedDesk.show({ tabs: ['chat', 'feedback'] }); // only these tabs, in this order; the first is selected
FeedDesk.openChat();                          // the user's single chat thread
FeedDesk.setMarketingOptIn(true);
const unread = useFeedDeskUnread();
<FeedDeskMarketingOptIn />                    // Apple 4.5.4 opt-in switch
<FeedDeskSupportSection />                    // ready-made support list for your settings screen
```

Restricted tabs are intersected with the tabs enabled for the project. If none of them is enabled, the widget opens with all tabs and logs a warning. The restriction lasts until the widget closes; push notifications, deep links and `openChat` always open unrestricted.

### Support section

`<FeedDeskSupportSection />` renders one row per enabled tab (icon, title, short description, unread badge on chat). Tapping a row opens the widget with only that tab.

```tsx
import { FeedDeskMarketingOptIn, FeedDeskSupportSection } from '@feeddesk/react-native';

function SettingsScreen() {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 24 }}>
      <FeedDeskSupportSection />
      <FeedDeskSupportSection tabs={['chat', 'feedback']} title="Help" showDescriptions={false} />
      <FeedDeskMarketingOptIn />
    </ScrollView>
  );
}
```

| Prop | Default | |
|---|---|---|
| `tabs` | all enabled tabs | rows to show, in this order (only enabled ones are rendered) |
| `title` | localized "Support" | section header text |
| `showTitle` | `true` | `false` hides the header |
| `showDescriptions` | `true` | `false` shows titles only |
| `style` | | container style |

PII (emails, phones, card numbers, password/token fields) is masked on the device before anything is sent.

## Appearance

Colors (light and dark palettes), corner radius and font come from the panel (Project settings → Widget appearance) or the MCP tool `update_widget_appearance`, and apply on the next config refresh without an app update. `brandColor` and `theme` passed in code always win over the remote values. The font is only a family name: link it in your app (for example with `expo-font` or `react-native.config.js` assets) or the system font is used.

## Push

```ts
await FeedDesk.setPushToken(token, { platform: 'ios', provider: 'apns', sandbox: __DEV__ });
await FeedDesk.removePushToken();

FeedDesk.handleNotification(remoteMessage.data);   // APNs object or FCM data (feeddesk is a JSON string)
FeedDesk.handleDeepLink('feeddesk://chat/<id>');   // chat | roadmap | feedback | changelog | survey | offer
```

When push is off, unseen in-app messages appear as a banner on the next app open.

## Retention and RevenueCat

When the project has retention enabled, a pending cancellation survey opens on app start (or from a `feeddesk://survey/<id>` push). Depending on the answer the user sees an offer card, a bug report or chat choice, a "what was missing?" form, or a thank-you screen. Prices never come from FeedDesk; the store paywall shows them in local currency.

Without RevenueCat, use the callback:

```ts
FeedDesk.init({ publishableKey, onOfferTapped: (offeringId) => openYourPaywall(offeringId) });
```

With the add-on:

```ts
import Purchases from 'react-native-purchases';
import RevenueCatUI from 'react-native-purchases-ui';
import { createRevenueCatPresenter } from '@feeddesk/react-native/revenuecat';

FeedDesk.init({ publishableKey, revenueCat: createRevenueCatPresenter({ purchases: Purchases, revenueCatUI: RevenueCatUI }) });
```

The add-on loads the offering with `Purchases.getOfferings()`, calls `RevenueCatUI.presentPaywall({ offering })` and reports `purchased` on success. Offer cards that the team sends in chat use the same flow.

## Example app

```sh
cd example && npm install
cp .env.example .env    # EXPO_PUBLIC_FEEDDESK_KEY, EXPO_PUBLIC_FEEDDESK_API
npx expo start --ios
```

## Development

```sh
npm run gen:locales   # regenerate src/i18n/generated from i18n/ (synced from sdk/shared/i18n in the FeedDesk monorepo)
npm run typecheck
npm test
npm run build         # lib/
```
