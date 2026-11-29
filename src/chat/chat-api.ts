import { query, type ApiClient } from '../api/client';
import type { ChatMessage, ChatStatus, FeedbackContext, MessagePage, UploadedAttachment, PickedFile } from '../types';
import { AttachmentUploader } from '../core/uploads';

export interface SendMessageBody {
  body?: string;
  attachmentIds?: string[];
  context?: FeedbackContext;
}

export interface ChatApi {
  status(): Promise<ChatStatus>;
  messages(before: string | null, limit: number): Promise<MessagePage>;
  send(body: SendMessageBody): Promise<ChatMessage>;
  read(): Promise<void>;
  upload(file: PickedFile): Promise<UploadedAttachment>;
}

export class RestChatApi implements ChatApi {
  private readonly uploader: AttachmentUploader;

  constructor(private readonly api: ApiClient) {
    this.uploader = new AttachmentUploader(api);
  }

  status(): Promise<ChatStatus> {
    return this.api.request<ChatStatus>('GET', '/sdk/v1/chat/status');
  }

  messages(before: string | null, limit: number): Promise<MessagePage> {
    return this.api.request<MessagePage>('GET', `/sdk/v1/chat/messages${query({ before, limit })}`);
  }

  send(body: SendMessageBody): Promise<ChatMessage> {
    return this.api.request<ChatMessage>('POST', '/sdk/v1/chat/messages', body);
  }

  async read(): Promise<void> {
    await this.api.request('POST', '/sdk/v1/chat/read');
  }

  upload(file: PickedFile): Promise<UploadedAttachment> {
    return this.uploader.upload(file, file.type === 'application/pdf' ? 'file' : 'image');
  }
}
