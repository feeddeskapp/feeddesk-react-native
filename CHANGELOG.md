## Unreleased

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
