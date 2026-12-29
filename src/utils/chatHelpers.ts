import type { Attachment, ChatMessage, Citation, Conversation } from '../types';

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const ACCEPTED_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.js',
  '.ts',
  '.tsx',
  '.jsx',
  '.py',
  '.html',
  '.css',
];

export function generateSafeId(prefix = 'id'): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

export function buildFallbackTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Nouvelle discussion';
  const max = 52;
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, max - 1).trimEnd()}…`;
}

export function classifyFile(
  fileName: string,
  mimeType: string
): Attachment['kind'] | null {
  const lowerName = fileName.toLowerCase();
  const lowerMime = mimeType.toLowerCase();

  if (
    lowerMime.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif)$/.test(lowerName)
  ) {
    return 'image';
  }
  if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
    return 'pdf';
  }
  if (
    lowerMime ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerName.endsWith('.docx')
  ) {
    return 'document';
  }
  if (
    lowerMime.startsWith('text/') ||
    lowerMime === 'application/json' ||
    /\.(txt|md|csv|json|js|ts|tsx|jsx|py|html|css|sql|yaml|yml|xml)$/.test(lowerName)
  ) {
    return 'text';
  }
  return null;
}

export function validateAttachmentFile(
  file: { name: string; size: number; type: string },
  currentCount: number,
  maxAllowed: number
): { valid: true; kind: Attachment['kind'] } | { valid: false; error: string } {
  if (currentCount >= maxAllowed) {
    return {
      valid: false,
      error: `Limite atteinte : ${maxAllowed} fichiers maximum par message avec votre formule.`,
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: `Le fichier « ${file.name} » est vide.` };
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      valid: false,
      error: `Le fichier « ${file.name} » dépasse la limite de 10 Mo.`,
    };
  }
  const kind = classifyFile(file.name, file.type);
  if (!kind) {
    return {
      valid: false,
      error: `Format non pris en charge pour « ${file.name} ». Utilisez PDF, Word (.docx), images ou fichiers texte.`,
    };
  }
  return { valid: true, kind };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

export function groupConversationsByDate(
  conversations: Conversation[],
  nowMs: number = Date.now()
): Array<{ label: string; items: Conversation[] }> {
  const pinned = conversations.filter((c) => c.pinned);
  const rest = conversations.filter((c) => !c.pinned);

  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const yesterdayMs = todayMs - 86_400_000;
  const weekMs = todayMs - 7 * 86_400_000;

  const groups: Record<string, Conversation[]> = {
    "Aujourd'hui": [],
    Hier: [],
    '7 derniers jours': [],
    'Plus ancien': [],
  };

  for (const conv of rest) {
    if (conv.updatedAt >= todayMs) {
      groups["Aujourd'hui"].push(conv);
    } else if (conv.updatedAt >= yesterdayMs) {
      groups.Hier.push(conv);
    } else if (conv.updatedAt >= weekMs) {
      groups['7 derniers jours'].push(conv);
    } else {
      groups['Plus ancien'].push(conv);
    }
  }

  const result: Array<{ label: string; items: Conversation[] }> = [];
  if (pinned.length > 0) {
    result.push({ label: 'Épinglées', items: pinned });
  }
  for (const label of ["Aujourd'hui", 'Hier', '7 derniers jours', 'Plus ancien']) {
    if (groups[label].length > 0) {
      result.push({ label, items: groups[label] });
    }
  }
  return result;
}

export function exportConversationToMarkdown(
  conversation: Conversation,
  messages: ChatMessage[]
): string {
  const lines: string[] = [
    `# ${conversation.title}`,
    '',
    `- Modèle : ${conversation.modelId}`,
    `- Langue : ${conversation.language}`,
    `- Exporté le : ${new Date().toLocaleDateString('fr-FR')}`,
    '',
    '---',
    '',
  ];

  for (const msg of messages) {
    lines.push(msg.role === 'user' ? '### Vous' : '### Verbe');
    if (msg.attachmentNames && msg.attachmentNames.length > 0) {
      lines.push(`*Pièces jointes : ${msg.attachmentNames.join(', ')}*`);
      lines.push('');
    }
    lines.push(msg.content);
    if (msg.citations && msg.citations.length > 0) {
      lines.push('');
      lines.push('**Sources :**');
      for (const c of msg.citations) {
        lines.push(`- [${c.title}](${c.url})`);
      }
    }
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  return lines.join('\n');
}

export interface SseEventPayload {
  type: 'delta' | 'citations' | 'done' | 'error';
  text?: string;
  citations?: Citation[];
  error?: string;
}

export function parseSseBuffer(buffer: string): {
  events: SseEventPayload[];
  remainder: string;
} {
  const events: SseEventPayload[] = [];
  const parts = buffer.split('\n\n');
  const remainder = parts.pop() ?? '';

  for (const chunk of parts) {
    const dataLine = chunk
      .split('\n')
      .find((line) => line.startsWith('data:'));
    if (!dataLine) continue;
    const raw = dataLine.slice(5).trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as SseEventPayload;
      if (parsed && typeof parsed.type === 'string') {
        events.push(parsed);
      }
    } catch {
      // Ignore malformed partial frame
    }
  }

  return { events, remainder };
}
