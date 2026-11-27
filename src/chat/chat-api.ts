import { query, type ApiClient } from '../api/client';
import type { ChatMessage, ChatStatus, Conversation, FeedbackContext, MessagePage, UploadedAttachment, PickedFile } from '../types';
import { AttachmentUploader } from '../core/uploads';

export interface StartedConversation {
  conversation: Conversation;
  message: ChatMessage;
}

export interface ChatApi {
  status(): Promise<ChatStatus>;
  conversations(): Promise<Conversation[]>;
  messages(conversationId: string, before: string | null, limit: number): Promise<MessagePage>;
  start(body: { message: string; attachmentIds?: string[]; context?: FeedbackContext }): Promise<StartedConversation>;
  send(conversationId: string, body: { body?: string; attachmentIds?: string[] }): Promise<ChatMessage>;
  read(conversationId: string): Promise<void>;
  upload(file: PickedFile): Promise<UploadedAttachment>;
}

const enc = encodeURIComponent;

export class RestChatApi implements ChatApi {
  private readonly uploader: AttachmentUploader;

  constructor(private readonly api: ApiClient) {
    this.uploader = new AttachmentUploader(api);
  }

  status(): Promise<ChatStatus> {
    return this.api.request<ChatStatus>('GET', '/sdk/v1/chat/status');
  }

  async conversations(): Promise<Conversation[]> {
    const res = await this.api.request<{ items?: Conversation[] }>('GET', '/sdk/v1/conversations');
    return res?.items ?? [];
  }

  messages(conversationId: string, before: string | null, limit: number): Promise<MessagePage> {
    return this.api.request<MessagePage>('GET', `/sdk/v1/conversations/${enc(conversationId)}/messages${query({ before, limit })}`);
  }

  start(body: { message: string; attachmentIds?: string[]; context?: FeedbackContext }): Promise<StartedConversation> {
    return this.api.request<StartedConversation>('POST', '/sdk/v1/conversations', body);
  }

  send(conversationId: string, body: { body?: string; attachmentIds?: string[] }): Promise<ChatMessage> {
    return this.api.request<ChatMessage>('POST', `/sdk/v1/conversations/${enc(conversationId)}/messages`, body);
  }

  async read(conversationId: string): Promise<void> {
    await this.api.request('POST', `/sdk/v1/conversations/${enc(conversationId)}/read`);
  }

  upload(file: PickedFile): Promise<UploadedAttachment> {
    return this.uploader.upload(file, file.type === 'application/pdf' ? 'file' : 'image');
  }
}
