import type { CancelReason, Offer, Survey, SurveyAnswerResult } from '../types';

export const DEFAULT_REASONS: readonly CancelReason[] = ['too_expensive', 'not_using', 'missing_feature', 'technical_issue', 'other'];

export type SurveyStep =
  | { name: 'choose'; reason: CancelReason | null; text: string; submitting: boolean; error: boolean }
  | { name: 'offer'; offer: Offer }
  | { name: 'technical' }
  | { name: 'feature'; submitting: boolean; error: boolean }
  | { name: 'thanks' }
  | { name: 'closed'; outcome: SurveyOutcome };

export type SurveyOutcome = 'dismissed' | 'offer_tapped' | 'offer_dismissed' | 'open_chat' | 'report_bug' | 'done';

export type SurveyEvent =
  | { type: 'select'; reason: CancelReason }
  | { type: 'text'; text: string }
  | { type: 'submit' }
  | { type: 'answered'; result: SurveyAnswerResult }
  | { type: 'failed' }
  | { type: 'offerTapped' }
  | { type: 'offerDismissed' }
  | { type: 'technical'; choice: 'chat' | 'report' }
  | { type: 'featureSubmit' }
  | { type: 'featureSent' }
  | { type: 'featureFailed' }
  | { type: 'close' };

export function sanitizeReasons(reasons: unknown): CancelReason[] {
  const list = Array.isArray(reasons) ? reasons.filter((r): r is CancelReason => DEFAULT_REASONS.includes(r as CancelReason)) : [];
  return list.length ? Array.from(new Set(list)) : DEFAULT_REASONS.slice();
}

export function initialStep(): SurveyStep {
  return { name: 'choose', reason: null, text: '', submitting: false, error: false };
}

export function nextStepFor(result: SurveyAnswerResult): SurveyStep {
  switch (result.next) {
    case 'offer':
      return result.offer && result.offer.impressionId && result.offer.offeringId ? { name: 'offer', offer: result.offer } : { name: 'thanks' };
    case 'bug_report':
      return { name: 'technical' };
    case 'feature_request':
      return { name: 'feature', submitting: false, error: false };
    default:
      return { name: 'thanks' };
  }
}

export function reduceSurvey(step: SurveyStep, event: SurveyEvent): SurveyStep {
  if (event.type === 'close') return step.name === 'closed' ? step : { name: 'closed', outcome: step.name === 'thanks' ? 'done' : 'dismissed' };
  switch (step.name) {
    case 'choose':
      if (event.type === 'select' && !step.submitting) return { ...step, reason: event.reason, error: false };
      if (event.type === 'text') return { ...step, text: event.text };
      if (event.type === 'submit' && step.reason && !step.submitting) return { ...step, submitting: true, error: false };
      if (event.type === 'failed' && step.submitting) return { ...step, submitting: false, error: true };
      if (event.type === 'answered' && step.submitting) return nextStepFor(event.result);
      return step;
    case 'offer':
      if (event.type === 'offerTapped') return { name: 'closed', outcome: 'offer_tapped' };
      if (event.type === 'offerDismissed') return { name: 'closed', outcome: 'offer_dismissed' };
      return step;
    case 'technical':
      if (event.type === 'technical') return { name: 'closed', outcome: event.choice === 'chat' ? 'open_chat' : 'report_bug' };
      return step;
    case 'feature':
      if (event.type === 'featureSubmit' && !step.submitting) return { ...step, submitting: true, error: false };
      if (event.type === 'featureFailed') return { ...step, submitting: false, error: true };
      if (event.type === 'featureSent') return { name: 'thanks' };
      return step;
    default:
      return step;
  }
}

export interface SurveySession {
  survey: Survey;
  step: SurveyStep;
}
