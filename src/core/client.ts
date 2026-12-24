import { ApiClient } from '../api/client';
import { FetchTransport } from '../api/transport';
import { RestBoardApi } from '../board/board-api';
import { BoardState } from '../board/board-state';
import { CrashStore } from '../capture/crash-store';
import { defaultErrorRuntime, ErrorHooks } from '../capture/error-hooks';
import { Telemetry } from '../capture/telemetry';
import { RestChatApi } from '../chat/chat-api';
import { ChatController } from '../chat/chat-controller';
import { RestContentApi, type ContentApi } from '../content/content-api';
import { ContextBuilder } from '../context/context';
import { LayeredDeviceInfo, PlatformDeviceInfo, type DeviceSnapshot, type PlatformLike } from '../context/device';
import { Translator } from '../i18n/translator';
import { AVAILABLE_LOCALES } from '../i18n/generated/catalog';
import { deviceCountry, deviceLocale, deviceTimezone, mapLocale, resolveLocale } from '../i18n/locale';
import { Session } from '../identity/session';
import { RestEngagementApi, type EngagementApi, type PushPlatform, type PushProvider, type PushRegistration } from '../inbox/engagement-api';
import { InboxState } from '../inbox/inbox-state';
import { parseDeepLink, parseNotification, tabForLink, type FeedDeskLink } from '../links/links';
import { RestRetentionApi, type RetentionApi } from '../retention/retention-api';
import { RestSubscriberLinkApi, type SubscriberLinkApi } from '../retention/subscriber-link-api';
import { SurveyController } from '../retention/survey-controller';
import { DEFAULT_REASONS, type SurveyOutcome } from '../retention/survey-flow';
import type { ConsoleEntry, FeedbackType, FeedDeskPurchaseStore, LogLevel, RemoteConfig, TabId, ThemeMode, UserTraits } from '../types';
import { DEFAULT_API_URL } from '../version';
import type { FeedDeskConfig } from './config';
import { FeedbackService } from './feedback';
import { RestMyFeedbackApi, type MyFeedbackApi } from './my-feedback';
import { Navigator } from './navigator';
import { Value } from './observable';
import { JsonStore, MemoryStorage } from './storage';
import { normalizeShow, resolveTabRestriction, supportTabs, tabChrome, type ShowOptions, type TabChrome, type TabResolution } from './tabs';
import { AttachmentUploader } from './uploads';

export interface ClientEnvironment {
  platform: PlatformLike;
  viewport(): { width: number; height: number } | undefined;
  locale?: () => string;
  warn?: (message: string) => void;
}

export interface PushOptions {
  platform?: PushPlatform;
  provider?: PushProvider;
  sandbox?: boolean;
}

const TAB_ORDER: TabId[] = ['feedback', 'board', 'roadmap', 'changelog', 'chat'];

export function availableTabs(config: RemoteConfig | null): TabId[] {
  const f = config?.features ?? {};
  return TAB_ORDER.filter((tab) => {
    if (tab === 'feedback') return f.feedback !== false;
    if (tab === 'board') return f.board === true;
    if (tab === 'roadmap') return f.roadmap ?? f.board ?? false;
    return f[tab] === true;
  });
}

export class FeedDeskClient {
  readonly api: ApiClient;
  readonly session: Session;
  readonly telemetry = new Telemetry();
  readonly feedback: FeedbackService;
  readonly board: BoardState;
  readonly content: ContentApi;
  readonly myFeedback: MyFeedbackApi;
  readonly chat: ChatController;
  readonly inbox: InboxState;
  readonly survey: SurveyController;
  readonly navigator = new Navigator();
  readonly unread = new Value(0);
  readonly marketingOptIn = new Value<boolean | null>(null);
  readonly translator: Value<Translator>;
  readonly languageTag: string;
  private readonly engagement: EngagementApi;
  private readonly retention: RetentionApi;
  private readonly subscriberLinks: SubscriberLinkApi;
  private readonly device: LayeredDeviceInfo;
  private readonly context: ContextBuilder;
  private readonly crashes: CrashStore;
  private readonly errorHooks: ErrorHooks;
  private push: PushRegistration | null = null;
  private warmTimer: ReturnType<typeof setTimeout> | null = null;
  private warmed = false;
  private lastSurveyCheck = 0;
  private destroyed = false;
  private crashGeneration = 0;
  private warnedRestriction: TabId[] | null = null;

  constructor(
    readonly config: FeedDeskConfig,
    private readonly env: ClientEnvironment,
  ) {
    const apiUrl = (config.apiUrl || DEFAULT_API_URL).replace(/\/+$/, '');
    const localeOf = env.locale ?? deviceLocale;
    const code = resolveLocale(config.language ? [config.language] : [localeOf()], AVAILABLE_LOCALES);
    const requested = config.language || localeOf();
    this.languageTag = mapLocale(requested) === code ? requested : code;
    this.translator = new Value(new Translator(code));
    this.api = new ApiClient({
      baseUrl: apiUrl,
      key: config.publishableKey,
      transport: config.transport ?? new FetchTransport(),
      language: () => this.languageTag,
    });
    const appInfo: DeviceSnapshot = {
      ...(config.appVersion ? { appVersion: config.appVersion } : {}),
      ...(config.buildNumber ? { buildNumber: config.buildNumber } : {}),
    };
    this.device = new LayeredDeviceInfo([new PlatformDeviceInfo(env.platform), config.deviceInfo, appInfo]);
    if (!config.storage) env.warn?.('[FeedDesk] No storage passed to init(); the anonymous id will not survive app restarts.');
    const store = new JsonStore(config.storage ?? new MemoryStorage());
    const scope = `${apiUrl}|${config.publishableKey}`;
    this.crashes = new CrashStore(store, `crash:${scope}`);
    this.session = new Session(this.api, store, scope, {
      locale: () => this.languageTag,
      timezone: deviceTimezone,
      country: deviceCountry,
      platform: () => (env.platform.OS === 'ios' ? 'ios' : env.platform.OS === 'android' ? 'android' : 'web'),
      appVersion: () => this.device.snapshot().then((s) => s.appVersion),
    });
    this.api.setAuth(this.session);
    this.context = new ContextBuilder({
      device: this.device,
      locale: () => this.languageTag,
      timezone: deviceTimezone,
      screen: () => this.telemetry.currentScreen,
      viewport: () => env.viewport(),
      widgetLanguage: () => this.translator.value.code,
      ...(config.customContext ? { custom: config.customContext } : {}),
    });
    this.feedback = new FeedbackService(this.api, new AttachmentUploader(this.api), this.telemetry, this.context, () => this.maskPII, () => this.forgetCrash());
    this.board = new BoardState(new RestBoardApi(this.api));
    this.content = new RestContentApi(this.api);
    this.myFeedback = new RestMyFeedbackApi(this.api);
    this.chat = new ChatController({
      api: new RestChatApi(this.api),
      auth: this.session,
      socketUrl: `${apiUrl}/sdk`,
      key: config.publishableKey,
      socketFactory: config.socketFactory ?? null,
      context: () => this.context.build(this.maskPII),
      logs: () => this.telemetry.snapshot(this.maskPII),
      onSent: () => this.forgetCrash(),
      onRead: () => void this.inbox.forgetChat(),
    });
    this.engagement = new RestEngagementApi(this.api);
    this.inbox = new InboxState(this.engagement);
    this.retention = new RestRetentionApi(this.api);
    this.subscriberLinks = new RestSubscriberLinkApi(this.api);
    this.survey = new SurveyController(this.retention, {
      submitFeature: async (message) => {
        await this.feedback.submit({ type: 'feature', message });
      },
      onOutcome: (outcome) => this.onSurveyOutcome(outcome),
    });
    this.chat.subscribe(() => this.syncUnread());
    this.inbox.subscribe(() => this.syncUnread());
    this.session.config.subscribe(() => this.reconcileRestriction());
    if (config.captureConsole) this.telemetry.captureConsole();
    this.errorHooks = this.createErrorHooks();
    if (config.captureErrors !== false) this.errorHooks.install({ rejections: config.captureRejections === true });
    setTimeout(() => {
      if (config.captureErrors !== false) void this.restoreCrash();
      void this.session.load().then(() => {
        if (this.marketingOptIn.value === null && this.session.marketingOptIn !== undefined) this.marketingOptIn.value = this.session.marketingOptIn;
      });
    }, 0);
  }

  private createErrorHooks(): ErrorHooks {
    let lastFatal: ConsoleEntry | null = null;
    return new ErrorHooks(this.config.errorRuntime ?? defaultErrorRuntime(), {
      record: (error, fatal) => {
        const entry = this.telemetry.recordError(error, fatal);
        if (fatal) lastFatal = entry;
      },
      persistFatal: () => (this.config.storage && lastFatal ? this.crashes.save(lastFatal) : null),
      withoutConsoleCapture: (fn) => this.telemetry.withoutConsoleCapture(fn),
    });
  }

  private async restoreCrash(): Promise<void> {
    const generation = this.crashGeneration;
    const entry = await this.crashes.load();
    if (entry && generation === this.crashGeneration) this.telemetry.previousCrash = entry;
  }

  private forgetCrash(): void {
    if (!this.telemetry.previousCrash) return;
    this.telemetry.previousCrash = null;
    void this.crashes.clear();
  }

  get remoteConfig(): RemoteConfig | null {
    return this.session.config.value;
  }

  get maskPII(): boolean {
    return this.config.piiMasking ?? this.remoteConfig?.privacy?.piiMasking ?? true;
  }

  get themeMode(): ThemeMode {
    return this.config.theme ?? this.remoteConfig?.widget?.theme ?? 'auto';
  }

  get brandColor(): string {
    return this.config.brandColor ?? this.remoteConfig?.project?.brandColor ?? '#14213D';
  }

  get tabs(): TabId[] {
    return availableTabs(this.remoteConfig);
  }

  get tabResolution(): TabResolution {
    return resolveTabRestriction(this.navigator.restriction, this.tabs);
  }

  chromeFor(tab: TabId): TabChrome {
    return tabChrome(this.tabResolution, tab);
  }

  supportTabs(requested?: readonly TabId[]): TabId[] {
    return supportTabs(this.remoteConfig ? this.tabs : null, requested);
  }

  get chatUnread(): number {
    return this.chat.unreadKnown ? this.chat.unread() : this.inbox.unreadChat();
  }

  get shakeEnabled(): boolean {
    return this.config.shakeToOpen ?? this.remoteConfig?.widget?.shakeToOpen ?? true;
  }

  get canScreenshot(): boolean {
    return Boolean(this.config.viewShot);
  }

  get canAnnotate(): boolean {
    return Boolean(this.config.viewShot && this.config.svg);
  }

  get knownEmail(): string | undefined {
    return this.session.email;
  }

  identify(userId: string | null, traits?: UserTraits): void {
    this.session.setUser(userId, traits ?? {});
    setTimeout(() => void this.afterIdentify(), 0);
  }

  private async afterIdentify(): Promise<void> {
    try {
      await this.session.ensure();
    } catch {
      return;
    }
    if (this.push) await this.registerPush(this.push);
    if (this.warmed) {
      void this.inbox.refresh(true);
      void this.checkSurvey(true);
    }
    if (this.chat.connected || this.chat.thread.loaded) {
      this.chat.clear();
      void this.chat.reconnect();
    }
  }

  async reset(): Promise<void> {
    const push = this.push;
    if (push) await this.engagement.removePush(push.token).catch(() => undefined);
    this.navigator.close();
    await this.session.reset();
    this.telemetry.clear();
    this.crashGeneration++;
    await this.crashes.clear();
    this.inbox.clear();
    this.chat.clear();
    this.chat.disconnect();
    this.survey.clear();
    this.marketingOptIn.value = null;
    if (push) {
      this.push = push;
      await this.registerPush(push);
    }
  }

  log(message: string, level: LogLevel = 'info'): void {
    this.telemetry.log(message, level);
  }

  recordError(error: unknown): void {
    this.telemetry.recordError(error);
  }

  track(event: string, data?: Record<string, unknown>): void {
    this.telemetry.breadcrumb('event', String(event), data);
  }

  setScreen(name: string): void {
    this.telemetry.screen(name);
  }

  private warnNoProvider(): void {
    if (!this.navigator.hasPresenter) this.env.warn?.('[FeedDesk] show() needs <FeedDeskProvider> around your app.');
  }

  show(tab?: TabId | FeedbackType, options?: { exclusive?: boolean }): void;
  show(options: ShowOptions): void;
  show(tab?: TabId | FeedbackType | ShowOptions, options?: { exclusive?: boolean }): void {
    this.warnNoProvider();
    const request = normalizeShow(tab, options);
    const restriction = request.restriction;
    const shown = request.type ?? request.tab;
    const crumb = { ...(shown ? { tab: shown } : {}), ...(restriction ? { tabs: restriction } : {}) };
    this.telemetry.breadcrumb('event', 'feeddesk.show', shown || restriction ? crumb : undefined);
    const resolution = resolveTabRestriction(restriction, this.tabs);
    if (request.type) {
      this.navigator.open([{ name: 'home', tab: 'feedback' }, { name: 'feedback', type: request.type }], restriction);
    } else {
      const selected = resolution.restricted ? (request.tab && resolution.tabs.includes(request.tab) ? request.tab : resolution.tabs[0]!) : this.resolveTab(request.tab ?? restriction?.[0]);
      this.navigator.open([{ name: 'home', tab: selected }], restriction);
    }
    this.warnRestrictionFallback(resolution);
    this.session.ensure().catch(() => undefined);
  }

  private warnRestrictionFallback(resolution: TabResolution): void {
    const restriction = this.navigator.restriction;
    if (!restriction || !resolution.fallback || !this.remoteConfig || this.warnedRestriction === restriction) return;
    this.warnedRestriction = restriction;
    this.env.warn?.(`[FeedDesk] show(): none of the requested tabs (${restriction.join(', ')}) are enabled for this project; showing all tabs.`);
  }

  private reconcileRestriction(): void {
    if (!this.navigator.visible || !this.navigator.restriction) return;
    const resolution = this.tabResolution;
    if (resolution.fallback) return this.warnRestrictionFallback(resolution);
    const top = this.navigator.top;
    if (top?.name === 'home' && !resolution.tabs.includes(top.tab)) this.navigator.setTab(resolution.tabs[0]!);
  }

  openChat(): void {
    this.warnNoProvider();
    this.navigator.open([{ name: 'home', tab: 'chat' }]);
  }

  hide(): void {
    this.navigator.close();
  }

  private resolveTab(tab?: TabId): TabId {
    const tabs = this.tabs;
    if (tab && (tabs.includes(tab) || !this.remoteConfig)) return tab;
    return tabs[0] ?? 'feedback';
  }

  handleDeepLink(url: string): boolean {
    const link = parseDeepLink(url);
    if (!link) return false;
    return this.openLink(link);
  }

  handleNotification(data: unknown): boolean {
    const link = parseNotification(data);
    if (!link) return false;
    return this.openLink(link);
  }

  private openLink(link: FeedDeskLink): boolean {
    void this.session
      .ensure()
      .then(() => this.inbox.markLinkSeen(link))
      .catch(() => undefined);
    if (link.type === 'survey') {
      void this.openSurvey(link.id);
      return true;
    }
    const tab = tabForLink(link);
    if (!tab) return false;
    if (tab === 'chat') this.openChat();
    else if (link.type === 'feedback' && link.id) this.navigator.open([{ name: 'home', tab: 'feedback' }, { name: 'myFeedback' }, { name: 'feedbackDetail', id: link.id }]);
    else if (tab === 'board' && link.id) this.navigator.open([{ name: 'home', tab: 'board' }, { name: 'boardItem', id: link.id }]);
    else this.navigator.open([{ name: 'home', tab }]);
    return true;
  }

  private async openSurvey(id: string | null): Promise<void> {
    let pending = null;
    try {
      await this.session.ensure();
      pending = await this.retention.pending();
    } catch {
      pending = null;
    }
    const survey = pending && (!id || pending.id === id) ? pending : id ? { id, reasons: DEFAULT_REASONS.slice() } : null;
    if (!survey) return;
    if (this.survey.begin(survey)) this.navigator.open([{ name: 'survey' }]);
  }

  private async loadConfig(): Promise<RemoteConfig | null> {
    await this.session.ensure();
    if (!this.session.config.value) {
      const config = await this.api.request<RemoteConfig>('GET', '/sdk/v1/config');
      if (config) this.session.applyConfig(config);
    }
    return this.session.config.value;
  }

  async checkSurvey(force = false): Promise<void> {
    if (!force && Date.now() - this.lastSurveyCheck < 60_000) return;
    this.lastSurveyCheck = Date.now();
    if (this.remoteConfig?.features?.retention !== true || this.survey.active) return;
    const survey = await this.retention.pending().catch(() => null);
    if (!survey || this.survey.wasHandled(survey.id) || this.navigator.visible) return;
    if (this.survey.begin(survey)) this.navigator.open([{ name: 'survey' }]);
  }

  private onSurveyOutcome(outcome: SurveyOutcome): void {
    if (outcome === 'open_chat') this.openChat();
    else if (outcome === 'report_bug') this.navigator.open([{ name: 'home', tab: 'feedback' }, { name: 'feedback', type: 'bug' }]);
    else this.navigator.close();
  }

  attachPresenter(): () => void {
    const detach = this.navigator.attach();
    this.scheduleWarmUp();
    return () => {
      detach();
      if (this.warmTimer) clearTimeout(this.warmTimer);
      this.warmTimer = null;
    };
  }

  private scheduleWarmUp(): void {
    if (this.warmed || this.warmTimer) return;
    this.warmTimer = setTimeout(() => {
      this.warmTimer = null;
      void this.warmUp();
    }, this.config.warmUpDelayMs ?? 1500);
  }

  async warmUp(): Promise<void> {
    if (this.warmed || this.destroyed) return;
    this.warmed = true;
    try {
      await this.loadConfig();
    } catch {
      return;
    }
    await Promise.all([this.inbox.refresh(true), this.checkSurvey(true), this.loadMarketingOptIn()]);
  }

  onForeground(): void {
    this.chat.setForeground(true);
    if (!this.warmed) return;
    void this.inbox.refresh();
    void this.checkSurvey();
  }

  onBackground(): void {
    this.chat.setForeground(false);
  }

  async setPushToken(token: string, options: PushOptions = {}): Promise<void> {
    const platform: PushPlatform = options.platform ?? (this.env.platform.OS === 'android' ? 'android' : this.env.platform.OS === 'ios' ? 'ios' : 'web');
    const registration: PushRegistration = {
      token,
      platform,
      ...(options.provider ? { provider: options.provider } : {}),
      ...(options.sandbox !== undefined ? { sandbox: options.sandbox } : {}),
    };
    this.push = registration;
    await this.registerPush(registration);
  }

  private async registerPush(registration: PushRegistration): Promise<void> {
    try {
      await this.engagement.registerPush(registration, this.languageTag, deviceTimezone());
    } catch (e) {
      this.env.warn?.(`[FeedDesk] push token registration failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  get purchaseAccountToken(): string | null {
    return this.session.endUserId.value;
  }

  async linkPurchase(store: FeedDeskPurchaseStore, id: string): Promise<void> {
    const key = typeof id === 'string' ? id.trim() : '';
    if (!key || key.length > 512) {
      this.env.warn?.('[FeedDesk] linkPurchase: id must be 1-512 characters');
      return;
    }
    try {
      await this.subscriberLinks.link(store, key);
    } catch (e) {
      this.env.warn?.(`[FeedDesk] purchase link failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async removePushToken(token?: string): Promise<void> {
    const target = token ?? this.push?.token;
    if (!target) return;
    if (this.push?.token === target) this.push = null;
    await this.engagement.removePush(target).catch(() => undefined);
  }

  async loadMarketingOptIn(): Promise<void> {
    const value = await this.engagement.marketingOptIn().catch(() => null);
    if (value !== null) this.marketingOptIn.value = value;
  }

  async setMarketingOptIn(optIn: boolean): Promise<boolean> {
    const previous = this.marketingOptIn.value;
    this.marketingOptIn.value = optIn;
    this.session.setMarketingOptIn(optIn);
    try {
      const confirmed = await this.engagement.setMarketingOptIn(optIn);
      this.marketingOptIn.value = confirmed;
      return confirmed === optIn;
    } catch {
      this.marketingOptIn.value = previous;
      return false;
    }
  }

  private syncUnread(): void {
    this.unread.value = this.inbox.unreadNonChat() + this.chatUnread;
  }

  destroy(): void {
    this.destroyed = true;
    if (this.warmTimer) clearTimeout(this.warmTimer);
    this.errorHooks.uninstall();
    this.telemetry.releaseConsole();
    this.chat.destroy();
    this.navigator.close();
  }
}
