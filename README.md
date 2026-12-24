# @feeddesk/react-native

In-app feedback (bug / feature / rating), screenshots with annotation, feature board, roadmap, changelog, live chat, push deep links and a subscription cancellation survey for React Native and Expo.

## Install

```sh
npm install @feeddesk/react-native
# recommended optional peers (all work in Expo Go)
npx expo install @react-native-async-storage/async-storage react-native-view-shot react-native-svg expo-sensors expo-image-picker expo-document-picker
```

| Optional peer | Enables | Without it |
|---|---|---|
| `@react-native-async-storage/async-storage` | persistent anonymous id + session | in-memory (new anonymous user per launch) |
| `react-native-view-shot` | screenshots | no screenshot button |
| `react-native-svg` (+ view-shot) | draw / arrow / text / blur annotation | screenshot attached as is |
| `expo-sensors` or `react-native-shake` | shake to open | open from code only |
| `expo-image-picker` + `expo-document-picker`, or `react-native-image-picker` + `@react-native-documents/picker` | "Choose photo" in the feedback form, "Choose photo" / "Choose PDF file" in the chat attach (+) sheet | screenshot and `pickAttachment` only |
| `react-native-device-info` or `expo-device` + `expo-application` | device model, app version | `Platform` values + `appVersion` from config |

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
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { accelerometerShake, expoMediaPicker } from '@feeddesk/react-native';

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
  captureErrors: true,            // uncaught JS errors with stack trace (default: true)
  captureRejections: true,        // unhandled promise rejections (default: false, see Errors)
  mediaPicker: expoMediaPicker(ImagePicker, DocumentPicker), // photo (form, chat) + PDF (chat)
  pickAttachment: async () => ({ uri, name, type }), // optional extra source in the attach sheet
});
```

Bare React Native: `mediaPicker: reactNativeMediaPicker(require('react-native-image-picker'), require('@react-native-documents/picker'))`. The chat accepts PNG, JPEG, WebP and PDF, up to 10 MB each and 5 per message. On iOS, add `NSPhotoLibraryUsageDescription` to `Info.plist` (Expo: the `expo-image-picker` config plugin `photosPermission`).

`init` only stores the configuration; identify and network work run in the background after the provider mounts.

## API

```ts
FeedDesk.identify('user-42', { email, name, revenueCatAppUserId, adaptyProfileId, plan: 'pro' });
FeedDesk.reset();
FeedDesk.log('message', 'warn');
FeedDesk.recordError(error);                  // an error you caught, with its stack trace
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

## Errors and stack traces

Uncaught JavaScript errors are recorded with their stack trace and attached to the next report the user sends. Nothing is sent on its own. The handler that was there before (React Native, Sentry, Crashlytics...) is still called. Turn it off with `captureErrors: false`.

**Fatal errors.** In release builds a fatal error closes the app. When `storage` is set, the SDK saves the error first (it waits 1 second at most) and attaches it to the first report sent after the restart, marked `[Previous session crash]`. It is dropped after 7 days or on `FeedDesk.reset()`.

**Caught errors.** Record them yourself, for example in an error boundary:

```tsx
class ErrorBoundary extends React.Component<React.PropsWithChildren> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    FeedDesk.recordError(error);
  }
  render() {
    return this.state.failed ? <Button title="Report the problem" onPress={() => FeedDesk.show('bug')} /> : this.props.children;
  }
}
```

**Promise rejections.** `captureRejections: true` records unhandled rejections on Hermes. Hermes has room for one rejection tracker only, so leave it off if Sentry, Crashlytics or a similar tool already tracks them.

Not covered: native crashes (Swift, Objective-C, Kotlin, Java) and ANRs. Stack traces of release bundles are minified; symbolicate them with your source map (`npx metro-symbolicate <map> < stack.txt`).

## Appearance

Colors (light and dark palettes), corner radius and font come from the panel (Project settings → Widget appearance) or the MCP tool `update_widget_appearance`, and apply on the next config refresh without an app update. `brandColor` and `theme` passed in code always win over the remote values. The font is only a family name: link it in your app (for example with `expo-font` or `react-native.config.js` assets) or the system font is used.

## Push

```ts
await FeedDesk.setPushToken(token, { platform: 'ios', provider: 'apns', sandbox: __DEV__ });
await FeedDesk.removePushToken();

FeedDesk.handleNotification(remoteMessage.data);   // APNs object or FCM data (feeddesk is a JSON string)
FeedDesk.handleDeepLink('feeddesk://chat/<id>');   // chat | roadmap | feedback | changelog | survey
```

When push is off, unseen in-app messages appear as a banner on the next app open.

## Cancellation survey

When the project has retention enabled, a pending cancellation survey opens on app start (or from a `feeddesk://survey/<id>` push). Depending on the answer the user sees a bug report or chat choice, a "what was missing?" form, or a thank-you screen. Pass `revenueCatAppUserId` to `identify` so FeedDesk can match RevenueCat cancellation webhooks to the user.

### Subscription recovery without RevenueCat

- **Adapty**: pass the Adapty profile id to `identify`, e.g. `FeedDesk.identify('user-42', { adaptyProfileId: profile.profileId })`.
- **App Store / Google Play server notifications**: the stores do not say which user bought, so link the purchase to the FeedDesk user in one of two ways:
  - Pass `FeedDesk.purchaseAccountToken` (the FeedDesk end user id, a UUID; `null` until the first identify finishes) as `appAccountToken` on iOS and `obfuscatedAccountIdAndroid` on Android when you start the purchase (react-native-iap and expo-iap accept both options).
  - Or call `linkPurchase` after a purchase or restore with the App Store original transaction id or the Google Play purchase token:

```ts
await FeedDesk.linkPurchase('app_store', originalTransactionId);
await FeedDesk.linkPurchase('play_store', purchaseToken);
await FeedDesk.linkPurchase('adapty', adaptyProfileId);
```

`linkPurchase` waits for the session and never throws; failures are logged as warnings.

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
