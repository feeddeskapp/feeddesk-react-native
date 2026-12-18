import type { RetentionApi } from '../src/retention/retention-api';
import { SurveyController } from '../src/retention/survey-controller';
import { initialStep, nextStepFor, reduceSurvey, sanitizeReasons, type SurveyOutcome } from '../src/retention/survey-flow';
import type { CancelReason, SurveyAnswerResult } from '../src/types';

describe('survey reducer', () => {
  it('branches on next', () => {
    expect(nextStepFor({ next: 'bug_report' })).toEqual({ name: 'technical' });
    expect(nextStepFor({ next: 'feature_request' }).name).toBe('feature');
    expect(nextStepFor({ next: 'thanks' })).toEqual({ name: 'thanks' });
    expect(nextStepFor({ next: 'offer' } as unknown as SurveyAnswerResult)).toEqual({ name: 'thanks' });
  });

  it('requires a reason before submit and ignores answers while idle', () => {
    let s = initialStep();
    expect(reduceSurvey(s, { type: 'submit' })).toBe(s);
    expect(reduceSurvey(s, { type: 'answered', result: { next: 'thanks' } })).toBe(s);
    s = reduceSurvey(s, { type: 'select', reason: 'other' });
    s = reduceSurvey(s, { type: 'text', text: 'hi' });
    s = reduceSurvey(s, { type: 'submit' });
    expect(s).toMatchObject({ name: 'choose', submitting: true, reason: 'other', text: 'hi' });
    expect(reduceSurvey(s, { type: 'failed' })).toMatchObject({ submitting: false, error: true });
  });

  it('closes with the right outcome', () => {
    expect(reduceSurvey({ name: 'technical' }, { type: 'technical', choice: 'chat' })).toEqual({ name: 'closed', outcome: 'open_chat' });
    expect(reduceSurvey({ name: 'technical' }, { type: 'technical', choice: 'report' })).toEqual({ name: 'closed', outcome: 'report_bug' });
    expect(reduceSurvey({ name: 'thanks' }, { type: 'close' })).toEqual({ name: 'closed', outcome: 'done' });
    expect(reduceSurvey(initialStep(), { type: 'close' })).toEqual({ name: 'closed', outcome: 'dismissed' });
  });

  it('never offers a discount reason', () => {
    expect(sanitizeReasons(['too_expensive', 'discount', 'other', 'other'])).toEqual(['too_expensive', 'other']);
    expect(sanitizeReasons(undefined)).toHaveLength(5);
  });
});

class FakeRetention implements RetentionApi {
  opened: string[] = [];
  answers: Array<{ reason: CancelReason; text?: string }> = [];
  constructor(private readonly result: SurveyAnswerResult) {}
  async pending() {
    return null;
  }
  async open(id: string) {
    this.opened.push(id);
  }
  async answer(_id: string, reason: CancelReason, text?: string) {
    this.answers.push({ reason, ...(text !== undefined ? { text } : {}) });
    return this.result;
  }
}

describe('survey controller', () => {
  it('opens a survey once and routes a technical issue to chat', async () => {
    const api = new FakeRetention({ next: 'bug_report', feedbackId: 'f1' });
    const outcomes: SurveyOutcome[] = [];
    const c = new SurveyController(api, { submitFeature: async () => undefined, onOutcome: (o) => outcomes.push(o) });
    expect(c.begin({ id: 's1', reasons: ['too_expensive', 'not_using', 'missing_feature', 'technical_issue', 'other'] })).toBe(true);
    expect(c.begin({ id: 's1', reasons: [] })).toBe(true);
    expect(api.opened).toEqual(['s1']);
    c.select('technical_issue');
    await c.submit();
    expect(c.step.name).toBe('technical');
    expect(api.answers).toEqual([{ reason: 'technical_issue' }]);
    c.technical('chat');
    expect(outcomes).toEqual(['open_chat']);
    expect(c.begin({ id: 's1', reasons: [] })).toBe(false);
  });

  it('sends free text only for "other" and handles feature requests', async () => {
    const api = new FakeRetention({ next: 'feature_request' });
    const features: string[] = [];
    const outcomes: SurveyOutcome[] = [];
    const c = new SurveyController(api, {
      submitFeature: async (m) => void features.push(m),
      onOutcome: (o) => outcomes.push(o),
    });
    c.begin({ id: 's2', reasons: [] });
    c.select('other');
    c.setText('long story');
    c.select('missing_feature');
    await c.submit();
    expect(api.answers).toEqual([{ reason: 'missing_feature' }]);
    expect(c.step.name).toBe('feature');
    await c.submitFeature('  dark mode ');
    expect(features).toEqual(['dark mode']);
    expect(c.step.name).toBe('thanks');
    c.close();
    expect(outcomes).toEqual(['done']);
  });

  it('reports dismissal when the survey is closed before answering', () => {
    const outcomes: SurveyOutcome[] = [];
    const c = new SurveyController(new FakeRetention({ next: 'thanks' }), { submitFeature: async () => undefined, onOutcome: (o) => outcomes.push(o) });
    c.begin({ id: 's3', reasons: [] });
    c.close();
    expect(outcomes).toEqual(['dismissed']);
  });
});
