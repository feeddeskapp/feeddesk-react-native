import type { ApiClient } from '../api/client';
import { maskCards } from '../capture/mask';
import type { Telemetry } from '../capture/telemetry';
import type { ContextBuilder } from '../context/context';
import type { FeedbackContext, FeedbackLogs, FeedbackType, PickedFile } from '../types';
import type { AttachmentKind, AttachmentUploader } from './uploads';

export interface FeedbackDraft {
  type: FeedbackType;
  message: string;
  title?: string;
  rating?: number;
  email?: string;
  image?: PickedFile | null;
  imageKind?: Extract<AttachmentKind, 'screenshot' | 'image'>;
}

export interface FeedbackRequest {
  type: FeedbackType;
  message: string;
  title?: string;
  rating?: number;
  email?: string;
  attachmentIds: string[];
  context: FeedbackContext;
  logs: FeedbackLogs;
}

export interface FeedbackCreated {
  id: string;
  number: number;
}

export function buildFeedbackRequest(
  draft: FeedbackDraft,
  attachmentIds: string[],
  context: FeedbackContext,
  logs: FeedbackLogs,
  pii: boolean,
): FeedbackRequest {
  const clean = (s: string) => (pii ? maskCards(s) : s);
  const body: FeedbackRequest = {
    type: draft.type,
    message: clean(draft.message.trim()).slice(0, 5000),
    attachmentIds,
    context,
    logs,
  };
  const title = draft.title?.trim();
  if (title) body.title = clean(title).slice(0, 200);
  if (draft.type === 'general' && draft.rating && draft.rating >= 1 && draft.rating <= 5) body.rating = Math.round(draft.rating);
  const email = draft.email?.trim();
  if (email) body.email = email;
  return body;
}

export class FeedbackService {
  constructor(
    private readonly api: ApiClient,
    private readonly uploader: AttachmentUploader,
    private readonly telemetry: Telemetry,
    private readonly context: ContextBuilder,
    private readonly maskPII: () => boolean,
    private readonly onSubmitted: () => void = () => undefined,
  ) {}

  async submit(draft: FeedbackDraft): Promise<FeedbackCreated> {
    const pii = this.maskPII();
    const attachmentIds: string[] = [];
    if (draft.image) attachmentIds.push((await this.uploader.upload(draft.image, draft.imageKind ?? 'screenshot')).id);
    const context = await this.context.build(pii);
    const body = buildFeedbackRequest(draft, attachmentIds, context, this.telemetry.snapshot(pii), pii);
    const created = await this.api.request<FeedbackCreated>('POST', '/sdk/v1/feedback', body);
    this.onSubmitted();
    return created;
  }
}
