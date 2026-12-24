import type { Transport } from '../api/transport';
import type { ErrorRuntime } from '../capture/error-hooks';
import type { MediaPicker } from '../attachments/media-picker';
import type { SocketFactory } from '../chat/realtime';
import type { DeviceInfoSource } from '../context/device';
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
  captureErrors?: boolean;
  captureRejections?: boolean;
  piiMasking?: boolean;
  inboxBanner?: boolean;
  customContext?: () => Record<string, unknown>;
  warmUpDelayMs?: number;
  transport?: Transport;
  socketFactory?: SocketFactory | null;
  errorRuntime?: ErrorRuntime;
}
