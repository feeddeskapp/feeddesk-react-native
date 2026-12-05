export type FeedbackType = 'bug' | 'feature' | 'general';
export type ThemeMode = 'light' | 'dark' | 'auto';
export type LogLevel = 'log' | 'info' | 'warn' | 'error' | 'debug';
export type TabId = 'feedback' | 'board' | 'roadmap' | 'changelog' | 'chat';

export interface RemoteConfig {
  project?: { id?: string; name?: string; brandColor?: string; defaultLanguage?: string };
  features?: {
    feedback?: boolean;
    chat?: boolean;
    board?: boolean;
    roadmap?: boolean;
    changelog?: boolean;
    retention?: boolean;
  };
  privacy?: { piiMasking?: boolean };
  widget?: { position?: string; theme?: ThemeMode; showLauncher?: boolean; shakeToOpen?: boolean; appearance?: WidgetAppearance };
}

export interface AppearancePalette {
  primary?: string;
  onPrimary?: string;
  accent?: string;
  background?: string;
  surface?: string;
  text?: string;
  mutedText?: string;
  border?: string;
}

export interface WidgetAppearance {
  fontFamily: string | null;
  cornerRadius: number | null;
  colors: { light: AppearancePalette; dark: AppearancePalette };
}

export interface UserTraits {
  email?: string;
  name?: string;
  revenueCatAppUserId?: string;
  [key: string]: unknown;
}

export interface ConsoleEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
}

export type BreadcrumbType = 'navigation' | 'event' | 'log' | 'custom';

export interface Breadcrumb {
  type: BreadcrumbType;
  message: string;
  timestamp: string;
  data?: Record<string, unknown>;
}

export interface FeedbackLogs {
  console: ConsoleEntry[];
  network: unknown[];
  breadcrumbs: Breadcrumb[];
}

export interface FeedbackContext {
  device?: string;
  deviceModel?: string;
  os?: string;
  osVersion?: string;
  appVersion?: string;
  buildNumber?: string;
  screen?: string;
  locale?: string;
  timezone?: string;
  viewport?: { width: number; height: number };
  sdk: { name: string; version: string };
  custom?: Record<string, unknown>;
}

export type FeedbackStatus = 'new' | 'in_review' | 'planned' | 'closed' | string;
export type RoadmapStatus = 'planned' | 'in_progress' | 'released';

export interface BoardItem {
  id: string;
  number: number;
  title: string | null;
  description?: string | null;
  status: FeedbackStatus;
  voteCount: number;
  createdAt: string;
  commentCount: number;
  roadmapItem?: { id: string; title: string; status: RoadmapStatus } | null;
  voted?: boolean;
  mine?: boolean;
}

export interface BoardComment {
  id: string;
  body: string;
  createdAt: string;
  fromTeam: boolean;
  authorName: string | null;
}

export interface BoardItemDetail extends BoardItem {
  comments: BoardComment[];
}

export interface BoardPage {
  items: BoardItem[];
  nextCursor: string | null;
  total: number;
}

export type BoardSort = 'votes' | 'newest';

export interface VoteResult {
  id: string;
  voteCount: number;
  voted: boolean;
}

export interface RoadmapItem {
  id: string;
  title: string;
  description: string | null;
  status: RoadmapStatus;
  releasedAt: string | null;
  voteCount: number;
  feedbackCount: number;
}

export interface RoadmapColumn {
  status: RoadmapStatus;
  items: RoadmapItem[];
}

export interface ChangelogEntry {
  id: string;
  title: string;
  body: string;
  version: string | null;
  publishedAt: string;
  roadmapItems: Array<{ id: string; title: string }>;
}

export interface InboxItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  deepLink: string | null;
  payload: Record<string, unknown> | null;
  createdAt: string;
}

export interface ChatStatus {
  enabled: boolean;
  online: boolean;
  businessHours?: unknown;
}

export interface ChatAttachment {
  id: string;
  kind: string;
  mimeType: string;
  size: number;
  fileName: string | null;
  width: number | null;
  height: number | null;
  url: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  sender: 'end_user' | 'team' | 'system';
  kind: 'text' | 'offer' | 'system' | string;
  body: string | null;
  payload: Record<string, unknown> | null;
  offerId?: string | null;
  createdAt: string;
  readAt: string | null;
  senderName: string | null;
  attachments: ChatAttachment[];
}

export interface MessagePage {
  items: ChatMessage[];
  hasMore: boolean;
  nextBefore: string | null;
  unread?: number;
}

export type CancelReason = 'too_expensive' | 'not_using' | 'missing_feature' | 'technical_issue' | 'other';

export interface Survey {
  id: string;
  reasons: CancelReason[];
  sentAt?: string | null;
}

export interface Offer {
  offerId?: string;
  offeringId: string;
  title: string;
  message: string;
  impressionId: string;
  purchaseMode: OfferPurchaseMode;
  packageId: string | null;
}

export type OfferPurchaseMode = 'paywall' | 'direct';

export type OfferResult = 'purchased' | 'cancelled' | 'unavailable';

export type SurveyNext = 'offer' | 'bug_report' | 'feature_request' | 'thanks';

export interface SurveyAnswerResult {
  next: SurveyNext;
  offer: Offer | null;
  feedbackId?: string | null;
}

export type OfferEventType = 'shown' | 'tapped' | 'dismissed' | 'purchased';

export interface PickedFile {
  uri: string;
  name: string;
  type: string;
  size?: number;
}

export interface UploadedAttachment {
  id: string;
  url: string;
  width?: number;
  height?: number;
}

export interface MyFeedbackItem {
  id: string;
  number: number;
  type: FeedbackType;
  status: FeedbackStatus;
  title: string | null;
  preview: string;
  createdAt: string;
  updatedAt?: string;
  replyCount: number;
}

export interface MyFeedbackDetail {
  id: string;
  number: number;
  type: FeedbackType;
  status: FeedbackStatus;
  title: string | null;
  message: string;
  createdAt: string;
  mergedInto?: { id: string; number: number; status: FeedbackStatus } | null;
  roadmapItem?: { id: string; title: string; status: RoadmapStatus } | null;
  comments: BoardComment[];
}
