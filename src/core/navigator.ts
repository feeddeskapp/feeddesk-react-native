import type { FeedbackType, Offer, TabId } from '../types';
import { Observable } from './observable';

export type Route =
  | { name: 'home'; tab: TabId }
  | { name: 'feedback'; type: FeedbackType }
  | { name: 'boardItem'; id: string }
  | { name: 'myFeedback' }
  | { name: 'feedbackDetail'; id: string }
  | { name: 'thread'; conversationId: string | null }
  | { name: 'survey' }
  | { name: 'offer'; offer: Offer };

export class Navigator extends Observable {
  visible = false;
  stack: Route[] = [];
  restriction: TabId[] | null = null;
  private presenterCount = 0;

  get hasPresenter(): boolean {
    return this.presenterCount > 0;
  }

  attach(): () => void {
    this.presenterCount++;
    this.changed();
    return () => {
      this.presenterCount = Math.max(0, this.presenterCount - 1);
      this.changed();
    };
  }

  get top(): Route | undefined {
    return this.stack[this.stack.length - 1];
  }

  open(stack: Route[], restriction: TabId[] | null = null): void {
    this.stack = stack;
    this.restriction = restriction;
    this.visible = true;
    this.changed();
  }

  push(route: Route): void {
    this.stack = [...this.stack, route];
    this.visible = true;
    this.changed();
  }

  replaceTop(route: Route): void {
    this.stack = [...this.stack.slice(0, -1), route];
    this.changed();
  }

  setTab(tab: TabId): void {
    const top = this.top;
    if (top?.name === 'home') this.replaceTop({ name: 'home', tab });
  }

  back(): void {
    if (this.stack.length <= 1) return this.close();
    this.stack = this.stack.slice(0, -1);
    this.changed();
  }

  close(): void {
    if (!this.visible) return;
    this.visible = false;
    this.stack = [];
    this.restriction = null;
    this.changed();
  }
}
