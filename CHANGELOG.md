## Unreleased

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
