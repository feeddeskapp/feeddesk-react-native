import type { Transport } from '../api/transport';
import type { MediaPicker } from '../attachments/media-picker';
import type { SocketFactory } from '../chat/realtime';
import type { DeviceInfoSource } from '../context/device';
import type { OfferPresenter } from '../retention/offer-presenter';
import type { OfferResultHandler, OfferTapHandler } from '../retention/offer-service';
import type { ShakeSource } from '../shake/shake';
import type { PickedFile, ThemeMode } from '../types';
import type { AsyncStorageLike } from './storage';

export interface CaptureOptions {
  format?: 'png' | 'jpg' | 'webp';
  quality?: number;
  result?: 'tmpfile' | 'base64' | 'data-uri';
}

export interface ViewShotModule {
  captureRef(view: unknown, options?: CaptureOptions): Promise<string>;
}

export type SvgModule = Record<string, unknown>;

export interface FeedDeskConfig {
  publishableKey: string;
  apiUrl?: string;
  language?: string;
  theme?: ThemeMode;
  brandColor?: string;
  onOfferTapped?: OfferTapHandler;
  onOfferResult?: OfferResultHandler;
  revenueCat?: OfferPresenter;
  appVersion?: string;
  buildNumber?: string;
  deviceInfo?: DeviceInfoSource;
  storage?: AsyncStorageLike;
  viewShot?: ViewShotModule;
  svg?: SvgModule;
  shake?: ShakeSource;
  shakeToOpen?: boolean;
  mediaPicker?: MediaPicker;
  pickAttachment?: () => Promise<PickedFile | null>;
  captureConsole?: boolean;
  piiMasking?: boolean;
  inboxBanner?: boolean;
  customContext?: () => Record<string, unknown>;
  warmUpDelayMs?: number;
  transport?: Transport;
  socketFactory?: SocketFactory | null;
}
