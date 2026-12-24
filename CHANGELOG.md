## 0.5.0

- Feedback forms show "Choose photo" when `mediaPicker` is set, also without `react-native-view-shot`.
- Live chat messages carry the same masked logs as feedback (`logs` in `POST /sdk/v1/chat/messages`), so your team sees errors in the conversation and in feedback created from it. A crash of the previous session is sent with the first report or chat message.

## 0.4.0

- Uncaught JavaScript errors are recorded with their stack trace and attached to the next report (`captureErrors`, on by default). The existing global error handler is still called.
- A fatal error in a release build is saved with `storage` before the app closes and attached to the first report sent after the restart (kept for 7 days, removed by `reset()`).
- `captureRejections` (off by default) records unhandled promise rejections on Hermes.
- `FeedDesk.recordError(error)` records errors you caught yourself.
- `captureConsole` now keeps the stack trace of `Error` objects passed to `console.*`.

## 0.3.0

- AI chat assistant: the SDK declares the `ai-sender` feature (`X-FeedDesk-Features` header and socket `auth.features`), so assistant replies arrive with `sender: 'ai'`. They are shown as incoming messages with the persona name and an always-visible "AI" badge, the typing indicator shows the assistant, and a "Talk to a human" button calls `POST /sdk/v1/chat/handoff` until the conversation is handed off. `ChatStatus.ai` (`{ enabled, personaName }`) is parsed and a short notice is shown under the chat status when the assistant is on. `SocketOptions.auth` now passes `{ key, token, features }`.
- **Breaking:** retention offers are removed for now; the cancellation survey stays. Removed: the `@feeddesk/react-native/revenuecat` entry (`createRevenueCatPresenter`) and the optional `react-native-purchases` / `react-native-purchases-ui` peers, the `onOfferTapped`, `onOfferResult` and `revenueCat` config options, the `Offer`, `OfferPurchaseMode`, `OfferResult`, `OfferEventType`, `OfferPresenter`, `PaywallOutcome`, `OfferTapHandler` and `OfferResultHandler` types, the offer screen and offer cards in the survey and chat, the `offer` deep link, push and in-app banner type, and offer event tracking (`POST /sdk/v1/offers/:impressionId/event`). The survey answer is now `{ next: 'bug_report' | 'feature_request' | 'thanks', feedbackId }`. Older `offer` chat messages are shown as ordinary team messages with their text.

## 0.2.0

- Chat attach (+) button opens one option sheet like the Swift SDK: screenshot (with `viewShot`), Choose photo, Choose PDF file and your `pickAttachment` source.
- New `mediaPicker` option with ready adapters: `expoMediaPicker(ImagePicker, DocumentPicker)` (expo-image-picker + expo-document-picker) and `reactNativeMediaPicker(ImagePicker, DocumentPicker)` (react-native-image-picker + @react-native-documents/picker). HEIC photos are requested in a compatible (JPEG) form.
- Fix: file uploads (chat attachments, feedback screenshots) are sent with `XMLHttpRequest`, because Expo's `fetch` rejects React Native `{ uri, name, type }` form parts ("Unsupported FormDataPart implementation").
- Up to 5 attachments per message; PNG, JPEG, WebP and PDF up to 10 MB are checked before upload, image previews in the composer.

## 0.1.1

- Chat is one continuous thread: the chat tab opens the conversation directly with the composer, older messages load on scroll and a date divider marks where a new conversation began. `openChat()` takes no id; `feeddesk://chat/<id>` links open the thread.
- Remote widget appearance (`widget.appearance`): light/dark colors, corner radius and font family from the panel or MCP; local `brandColor` and `theme` still win.
- Tapping a FeedDesk push or inbox banner of type `offer` (win-back after a cancellation) opens a standalone offer card and reports shown, tapped and dismissed; it only opens when subscription recovery is enabled and the offer payload is present.
- Team chat messages can carry buttons (`payload.actions`) that open the feedback form, bug report, feature request, requests board, roadmap or changelog; buttons for tabs the project has turned off are hidden.
- `FeedDesk.show(tab, { exclusive: true })` and `FeedDesk.show({ tabs: [...] })` open the widget with only the given tabs; push, deep links and `openChat` stay unrestricted.
- `<FeedDeskSupportSection />`: ready-made support list for settings screens with icons, descriptions and the chat unread badge.

## 0.1.0

- Initial public release of `@feeddesk/react-native`.
- In-app feedback with screenshots and annotation, shake to open, automatic context and logs.
- Requests board with voting, roadmap, changelog and live chat.
- Push token registration, notification and deep link handling.
- Subscription recovery survey and offers; optional `@feeddesk/react-native/revenuecat` entry that opens RevenueCat paywalls.
- Default API: `https://api.feeddesk.app`.
