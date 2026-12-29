import type { Attachment, BillingCycle, Citation, ModelId, PlanId } from '../types';
import { parseSseBuffer } from '../utils/chatHelpers';

export interface StreamChatParams {
  modelId: ModelId;
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments: Attachment[];
  useWebSearch: boolean;
  language: string;
  systemPrompt?: string;
  signal?: AbortSignal;
  onDelta: (text: string) => void;
  onCitations: (citations: Citation[]) => void;
}

export async function streamChatCompletion(params: StreamChatParams): Promise<void> {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      modelId: params.modelId,
      message: params.message,
      history: params.history.slice(-24),
      attachments: params.attachments.map((att) => ({
        name: att.name,
        mimeType: att.mimeType,
        kind: att.kind,
        base64Data: att.base64Data,
        extractedText: att.extractedText,
      })),
      useWebSearch: params.useWebSearch,
      language: params.language,
      systemPrompt: params.systemPrompt,
    }),
  });

  if (!response.ok) {
    let message = 'Erreur lors de la connexion au service IA.';
    try {
      const errJson = (await response.json()) as { error?: string };
      if (errJson.error) message = errJson.error;
    } catch {
      // keep default
    }
    throw new Error(message);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('Impossible de lire le flux de réponse en temps réel.');
  }

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { events, remainder } = parseSseBuffer(buffer);
    buffer = remainder;

    for (const evt of events) {
      if (evt.type === 'delta' && evt.text) {
        params.onDelta(evt.text);
      } else if (evt.type === 'citations' && evt.citations) {
        params.onCitations(evt.citations);
      } else if (evt.type === 'error') {
        throw new Error(evt.error || 'Une erreur IA est survenue.');
      } else if (evt.type === 'done') {
        return;
      }
    }
  }
}

export async function generateConversationTitle(
  prompt: string,
  language: string
): Promise<string> {
  try {
    const response = await fetch('/api/title', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: prompt.slice(0, 400), language }),
    });
    if (!response.ok) return prompt.slice(0, 48).trim();
    const data = (await response.json()) as { title?: string };
    return data.title?.trim() || prompt.slice(0, 48).trim();
  } catch {
    return prompt.slice(0, 48).trim();
  }
}

export async function parseWordDocument(
  fileName: string,
  base64Data: string
): Promise<{ text: string; wordCount: number }> {
  const response = await fetch('/api/parse-document', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName, base64Data }),
  });
  const data = (await response.json()) as {
    text?: string;
    wordCount?: number;
    error?: string;
  };
  if (!response.ok || typeof data.text !== 'string') {
    throw new Error(data.error || 'Impossible d’analyser ce document Word.');
  }
  return { text: data.text, wordCount: data.wordCount ?? 0 };
}

export async function startBillingCheckout(params: {
  planId: Exclude<PlanId, 'gratuit'>;
  billingCycle: BillingCycle;
  customerEmail?: string;
}): Promise<{ configured: boolean; url?: string; message?: string }> {
  const response = await fetch('/api/billing/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await response.json()) as {
    configured?: boolean;
    url?: string;
    message?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || 'Impossible d’initialiser le paiement.');
  }
  return {
    configured: Boolean(data.configured),
    url: data.url,
    message: data.message,
  };
}
