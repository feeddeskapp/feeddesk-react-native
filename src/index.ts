export { FeedDesk } from './FeedDesk';
export { FeedDeskProvider, type FeedDeskProviderProps } from './ui/FeedDeskProvider';
export { FeedDeskMarketingOptIn } from './ui/MarketingOptIn';
export { FeedDeskSupportSection, type FeedDeskSupportSectionProps } from './ui/SupportSection';
export { useFeedDeskUnread, useFeedDeskClient } from './ui/hooks';
export { FeedDeskClient, availableTabs, type PushOptions } from './core/client';
export type { FeedDeskConfig, ViewShotModule, SvgModule } from './core/config';
export type { ShowOptions } from './core/tabs';
export type { AsyncStorageLike } from './core/storage';
export { FeedDeskApiError } from './api/errors';
export type { Transport, TransportRequest, TransportResponse } from './api/transport';
export {
  expoMediaPicker,
  reactNativeMediaPicker,
  type MediaPicker,
  type ExpoImagePickerLike,
  type ExpoDocumentPickerLike,
  type RNImagePickerLike,
  type RNDocumentPickerLike,
} from './attachments/media-picker';
export { accelerometerShake, reactNativeShake, ShakeDetector, type ShakeSource } from './shake/shake';
export { expoDeviceInfo, reactNativeDeviceInfo, type DeviceInfoSource, type DeviceSnapshot } from './context/device';
export { parseDeepLink, parseNotification, type FeedDeskLink } from './links/links';
export type * from './types';
