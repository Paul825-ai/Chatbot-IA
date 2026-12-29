import type { ChatMessage, Conversation, UserProfile } from '../types';
import { getCurrentMonthKey } from './plans';

const KEYS = {
  profile: 'verbe_guest_profile_v1',
  conversations: 'verbe_guest_conversations_v1',
  messagesPrefix: 'verbe_guest_messages_v1_',
};

export function getDefaultGuestProfile(): UserProfile {
  return {
    uid: 'guest',
    displayName: 'Invité',
    theme: 'light',
    preferredModel: 'gemini-3.5-flash-lite',
    defaultLanguage: 'Français',
    systemPrompt: '',
    plan: 'gratuit',
    billingCycle: 'monthly',
    monthlyMessageCount: 0,
    monthlyResetKey: getCurrentMonthKey(),
  };
}

export function loadGuestProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(KEYS.profile);
    if (!raw) return getDefaultGuestProfile();
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      ...getDefaultGuestProfile(),
      ...parsed,
      uid: 'guest',
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
    };
  } catch {
    return getDefaultGuestProfile();
  }
}

export function saveGuestProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(KEYS.profile, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadGuestConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(KEYS.conversations);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Conversation[]) : [];
  } catch {
    return [];
  }
}

export function saveGuestConversations(conversations: Conversation[]): void {
  try {
    localStorage.setItem(KEYS.conversations, JSON.stringify(conversations.slice(0, 60)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadGuestMessages(conversationId: string): ChatMessage[] {
  try {
    const raw = localStorage.getItem(`${KEYS.messagesPrefix}${conversationId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChatMessage[]) : [];
  } catch {
    return [];
  }
}

export function saveGuestMessages(conversationId: string, messages: ChatMessage[]): void {
  try {
    // Never persist ephemeral base64 binary attachments in localStorage
    const sanitized = messages.slice(-120).map((m) => ({
      ...m,
      localAttachments: undefined,
      isStreaming: false,
    }));
    localStorage.setItem(`${KEYS.messagesPrefix}${conversationId}`, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors
  }
}

export function deleteGuestMessages(conversationId: string): void {
  try {
    localStorage.removeItem(`${KEYS.messagesPrefix}${conversationId}`);
  } catch {
    // Ignore
  }
}

export function clearAllGuestData(): void {
  try {
    const convs = loadGuestConversations();
    for (const c of convs) {
      localStorage.removeItem(`${KEYS.messagesPrefix}${c.id}`);
    }
    localStorage.removeItem(KEYS.conversations);
  } catch {
    // Ignore
  }
}
