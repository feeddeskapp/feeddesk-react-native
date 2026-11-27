import type { ApiClient } from '../api/client';
import type { PickedFile, UploadedAttachment } from '../types';

export type AttachmentKind = 'screenshot' | 'image' | 'file';

export class AttachmentUploader {
  constructor(private readonly api: ApiClient) {}

  upload(file: PickedFile, kind: AttachmentKind): Promise<UploadedAttachment> {
    const form = new FormData();
    form.append('file', { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
    form.append('kind', kind);
    return this.api.request<UploadedAttachment>('POST', '/sdk/v1/attachments', form);
  }
}
