import type { ChatMessage } from '../types';

export const AI_HANDOFF_EVENT = 'ai_handoff';

export function isAiMessage(message: Pick<ChatMessage, 'sender'>): boolean {
  return message.sender === 'ai';
}

export function aiPersona(message: Pick<ChatMessage, 'payload' | 'senderName'>): string | null {
  const persona = message.payload?.persona;
  if (typeof persona === 'string' && persona.trim()) return persona;
  return message.senderName?.trim() ? message.senderName : null;
}

export function isHandoffNotice(message: Pick<ChatMessage, 'sender' | 'kind' | 'payload'>): boolean {
  return (message.sender === 'system' || message.kind === 'system') && message.payload?.event === AI_HANDOFF_EVENT;
}

export function needsHandoff(messages: readonly ChatMessage[], conversationId: string | null): boolean {
  if (!conversationId) return false;
  let hasAi = false;
  for (const m of messages) {
    if (m.conversationId !== conversationId) continue;
    if (isHandoffNotice(m)) return false;
    if (isAiMessage(m)) hasAi = true;
  }
  return hasAi;
}
