import { Observable } from '../core/observable';
import type { CancelReason, Survey } from '../types';
import type { OfferService } from './offer-service';
import type { RetentionApi } from './retention-api';
import { initialStep, reduceSurvey, sanitizeReasons, type SurveyEvent, type SurveyOutcome, type SurveyStep } from './survey-flow';

export interface SurveyHost {
  submitFeature(message: string): Promise<void>;
  onOutcome(outcome: SurveyOutcome): void;
}

export class SurveyController extends Observable {
  survey: Survey | null = null;
  step: SurveyStep = initialStep();
  private readonly handled = new Set<string>();

  constructor(
    private readonly api: RetentionApi,
    private readonly offers: OfferService,
    private readonly host: SurveyHost,
  ) {
    super();
  }

  get active(): boolean {
    return this.survey !== null && this.step.name !== 'closed';
  }

  wasHandled(id: string): boolean {
    return this.handled.has(id);
  }

  begin(survey: Survey): boolean {
    if (this.active && this.survey?.id === survey.id) return true;
    if (this.handled.has(survey.id)) return false;
    this.handled.add(survey.id);
    this.survey = { ...survey, reasons: sanitizeReasons(survey.reasons) };
    this.step = initialStep();
    this.changed();
    void this.api.open(survey.id).catch(() => undefined);
    return true;
  }

  private dispatch(event: SurveyEvent): SurveyStep {
    const prev = this.step;
    this.step = reduceSurvey(prev, event);
    if (this.step !== prev) {
      this.changed();
      if (this.step.name === 'offer' && prev.name !== 'offer') void this.offers.shown(this.step.offer);
      if (this.step.name === 'closed' && prev.name !== 'closed') this.host.onOutcome(this.step.outcome);
    }
    return this.step;
  }

  select(reason: CancelReason): void {
    this.dispatch({ type: 'select', reason });
  }

  setText(text: string): void {
    this.dispatch({ type: 'text', text });
  }

  async submit(): Promise<void> {
    const survey = this.survey;
    const before = this.step;
    if (!survey || before.name !== 'choose' || !before.reason) return;
    const after = this.dispatch({ type: 'submit' });
    if (after === before) return;
    try {
      const result = await this.api.answer(survey.id, before.reason, before.reason === 'other' ? before.text : undefined);
      this.dispatch({ type: 'answered', result });
    } catch {
      this.dispatch({ type: 'failed' });
    }
  }

  async tapOffer(): Promise<void> {
    const step = this.step;
    if (step.name !== 'offer') return;
    this.dispatch({ type: 'offerTapped' });
    await this.offers.tapped(step.offer);
  }

  dismissOffer(): void {
    const step = this.step;
    if (step.name !== 'offer') return;
    void this.offers.dismissed(step.offer);
    this.dispatch({ type: 'offerDismissed' });
  }

  technical(choice: 'chat' | 'report'): void {
    this.dispatch({ type: 'technical', choice });
  }

  async submitFeature(message: string): Promise<void> {
    if (!message.trim()) return;
    const before = this.step;
    if (this.dispatch({ type: 'featureSubmit' }) === before) return;
    try {
      await this.host.submitFeature(message.trim());
      this.dispatch({ type: 'featureSent' });
    } catch {
      this.dispatch({ type: 'featureFailed' });
    }
  }

  close(): void {
    if (!this.survey) return;
    const step = this.step;
    if (step.name === 'offer') void this.offers.dismissed(step.offer);
    this.dispatch({ type: 'close' });
  }

  clear(): void {
    this.survey = null;
    this.step = initialStep();
    this.handled.clear();
    this.changed();
  }
}
