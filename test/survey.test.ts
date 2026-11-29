import { OfferService } from '../src/retention/offer-service';
import type { OfferPresenter } from '../src/retention/offer-presenter';
import type { RetentionApi } from '../src/retention/retention-api';
import { SurveyController } from '../src/retention/survey-controller';
import { initialStep, nextStepFor, reduceSurvey, sanitizeReasons, type SurveyOutcome } from '../src/retention/survey-flow';
import type { CancelReason, Offer, OfferEventType, SurveyAnswerResult } from '../src/types';

const offer: Offer = { offerId: 'o1', offeringId: 'winback', title: 'Stay', message: 'Special', impressionId: 'imp1', purchaseMode: 'paywall', packageId: null };

describe('survey reducer', () => {
  it('branches on next', () => {
    expect(nextStepFor({ next: 'offer', offer })).toEqual({ name: 'offer', offer });
    expect(nextStepFor({ next: 'offer', offer: null })).toEqual({ name: 'thanks' });
    expect(nextStepFor({ next: 'bug_report', offer: null })).toEqual({ name: 'technical' });
    expect(nextStepFor({ next: 'feature_request', offer: null }).name).toBe('feature');
    expect(nextStepFor({ next: 'thanks', offer: null })).toEqual({ name: 'thanks' });
  });

  it('requires a reason before submit and ignores answers while idle', () => {
    let s = initialStep();
    expect(reduceSurvey(s, { type: 'submit' })).toBe(s);
    expect(reduceSurvey(s, { type: 'answered', result: { next: 'thanks', offer: null } })).toBe(s);
    s = reduceSurvey(s, { type: 'select', reason: 'other' });
    s = reduceSurvey(s, { type: 'text', text: 'hi' });
    s = reduceSurvey(s, { type: 'submit' });
    expect(s).toMatchObject({ name: 'choose', submitting: true, reason: 'other', text: 'hi' });
    expect(reduceSurvey(s, { type: 'failed' })).toMatchObject({ submitting: false, error: true });
  });

  it('closes with the right outcome', () => {
    expect(reduceSurvey({ name: 'offer', offer }, { type: 'offerTapped' })).toEqual({ name: 'closed', outcome: 'offer_tapped' });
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
  events: Array<[string, OfferEventType]> = [];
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
  async offerEvent(id: string, type: OfferEventType) {
    this.events.push([id, type]);
  }
}

describe('survey controller', () => {
  it('runs survey -> offer -> paywall and reports events once', async () => {
    const api = new FakeRetention({ next: 'offer', offer, feedbackId: 'f1' });
    const tapped: string[] = [];
    const presenter: OfferPresenter = { present: async () => 'purchased' };
    const offers = new OfferService(api, () => ({ onOfferTapped: (id) => void tapped.push(id), presenter }));
    const outcomes: SurveyOutcome[] = [];
    const c = new SurveyController(api, offers, { submitFeature: async () => undefined, onOutcome: (o) => outcomes.push(o) });
    expect(c.begin({ id: 's1', reasons: ['too_expensive', 'not_using', 'missing_feature', 'technical_issue', 'other'] })).toBe(true);
    expect(c.begin({ id: 's1', reasons: [] })).toBe(true);
    expect(api.opened).toEqual(['s1']);
    c.select('too_expensive');
    await c.submit();
    expect(c.step.name).toBe('offer');
    expect(api.answers).toEqual([{ reason: 'too_expensive' }]);
    await c.tapOffer();
    expect(tapped).toEqual(['winback']);
    expect(api.events).toEqual([
      ['imp1', 'shown'],
      ['imp1', 'tapped'],
      ['imp1', 'purchased'],
    ]);
    expect(outcomes).toEqual(['offer_tapped']);
    expect(c.begin({ id: 's1', reasons: [] })).toBe(false);
  });

  it('sends free text only for "other" and handles feature requests', async () => {
    const api = new FakeRetention({ next: 'feature_request', offer: null });
    const features: string[] = [];
    const outcomes: SurveyOutcome[] = [];
    const c = new SurveyController(api, new OfferService(api, () => ({})), {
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

  it('reports dismissal when the offer card is closed', async () => {
    const api = new FakeRetention({ next: 'offer', offer });
    const c = new SurveyController(api, new OfferService(api, () => ({})), { submitFeature: async () => undefined, onOutcome: () => undefined });
    c.begin({ id: 's3', reasons: [] });
    c.select('not_using');
    await c.submit();
    c.dismissOffer();
    expect(api.events.map((e) => e[1])).toEqual(['shown', 'dismissed']);
    expect(c.step).toEqual({ name: 'closed', outcome: 'offer_dismissed' });
  });
});
