import { maskText, maskValue } from '../capture/mask';
import type { FeedbackContext } from '../types';
import { SDK_NAME, SDK_VERSION } from '../version';
import type { DeviceInfoSource } from './device';

export interface ContextEnvironment {
  device: DeviceInfoSource;
  locale(): string;
  timezone(): string | undefined;
  screen(): string | undefined;
  viewport(): { width: number; height: number } | undefined;
  widgetLanguage(): string;
  custom?: () => Record<string, unknown> | undefined;
}

export class ContextBuilder {
  constructor(private readonly env: ContextEnvironment) {}

  async build(pii: boolean): Promise<FeedbackContext> {
    const snapshot = await this.env.device.snapshot().catch(() => ({}));
    const ctx: FeedbackContext = { ...snapshot, locale: this.env.locale(), sdk: { name: SDK_NAME, version: SDK_VERSION } };
    const screen = this.env.screen();
    if (screen) ctx.screen = pii ? maskText(screen) : screen;
    const tz = this.env.timezone();
    if (tz) ctx.timezone = tz;
    const viewport = this.env.viewport();
    if (viewport) ctx.viewport = viewport;
    let custom: Record<string, unknown> = { widgetLanguage: this.env.widgetLanguage() };
    try {
      const extra = this.env.custom?.();
      if (extra && typeof extra === 'object') custom = { ...extra, ...custom };
    } catch {
      void 0;
    }
    ctx.custom = maskValue(custom, pii) as Record<string, unknown>;
    return maskValue(ctx, false) as FeedbackContext;
  }
}
