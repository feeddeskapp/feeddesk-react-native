import type { ApiClient } from '../api/client';
import { offerFromPayload } from './offer-service';
import type { CancelReason, OfferEventType, Survey, SurveyAnswerResult } from '../types';

export interface RetentionApi {
  pending(): Promise<Survey | null>;
  open(surveyId: string): Promise<void>;
  answer(surveyId: string, reason: CancelReason, text?: string): Promise<SurveyAnswerResult>;
  offerEvent(impressionId: string, type: OfferEventType): Promise<void>;
}

const enc = encodeURIComponent;

export class RestRetentionApi implements RetentionApi {
  constructor(private readonly api: ApiClient) {}

  async pending(): Promise<Survey | null> {
    const res = await this.api.request<{ survey?: Survey | null }>('GET', '/sdk/v1/surveys/pending');
    return res?.survey ?? null;
  }

  async open(surveyId: string): Promise<void> {
    await this.api.request('POST', `/sdk/v1/surveys/${enc(surveyId)}/open`);
  }

  async answer(surveyId: string, reason: CancelReason, text?: string): Promise<SurveyAnswerResult> {
    const trimmed = text?.trim();
    const res = await this.api.request<SurveyAnswerResult>('POST', `/sdk/v1/surveys/${enc(surveyId)}/answer`, {
      reason,
      ...(trimmed ? { text: trimmed.slice(0, 2000) } : {}),
    });
    return { ...res, offer: offerFromPayload(res?.offer as unknown as Record<string, unknown> | null) };
  }

  async offerEvent(impressionId: string, type: OfferEventType): Promise<void> {
    await this.api.request('POST', `/sdk/v1/offers/${enc(impressionId)}/event`, { type });
  }
}
