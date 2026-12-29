import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type {
  BillingCycle,
  ChatMessage,
  Citation,
  Conversation,
  ModelId,
  PlanId,
  ThemeMode,
  UserProfile,
} from '../types';
import { getCurrentMonthKey } from '../utils/plans';
import { db, handleFirestoreError, OperationType } from './firebase';

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/account`;
  const monthKey = getCurrentMonthKey();

  try {
    const profileRef = doc(db, 'users', user.uid);
    const snap = await getDoc(profileRef);

    // Always sync isolated private email doc when verified
    if (user.email) {
      const privateRef = doc(db, 'users', user.uid, 'private', 'account');
      const privateSnap = await getDoc(privateRef);
      if (!privateSnap.exists()) {
        await setDoc(privateRef, {
          uid: user.uid,
          email: user.email.slice(0, 254),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: user.uid,
        displayName: String(data.displayName || user.displayName || 'Utilisateur'),
        email: user.email ?? undefined,
        photoURL: data.photoURL ? String(data.photoURL) : user.photoURL ?? undefined,
        theme: data.theme === 'dark' ? 'dark' : 'light',
        preferredModel: (['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-helium-thinking'].includes(
          data.preferredModel
        )
          ? data.preferredModel
          : 'gemini-helium') as ModelId,
        defaultLanguage: String(data.defaultLanguage || 'Français'),
        systemPrompt: String(data.systemPrompt || ''),
        plan: (['gratuit', 'premium', 'professionnel'].includes(data.plan)
          ? data.plan
          : 'gratuit') as PlanId,
        billingCycle: data.billingCycle === 'annual' ? 'annual' : 'monthly',
        monthlyMessageCount: typeof data.monthlyMessageCount === 'number' ? data.monthlyMessageCount : 0,
        monthlyResetKey: String(data.monthlyResetKey || monthKey),
      };
    }

    const displayName = (user.displayName || user.email?.split('@')[0] || 'Utilisateur').slice(0, 100);
    const payload: Record<string, unknown> = {
      uid: user.uid,
      displayName,
      theme: 'light',
      preferredModel: 'gemini-3.5-flash-lite',
      defaultLanguage: 'Français',
      systemPrompt: '',
      plan: 'gratuit',
      billingCycle: 'monthly',
      monthlyMessageCount: 0,
      monthlyResetKey: monthKey,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.photoURL) {
      payload.photoURL = user.photoURL.slice(0, 500);
    }

    await setDoc(profileRef, payload);

    return {
      uid: user.uid,
      displayName,
      email: user.email ?? undefined,
      photoURL: user.photoURL ?? undefined,
      theme: 'light',
      preferredModel: 'gemini-3.5-flash-lite',
      defaultLanguage: 'Français',
      systemPrompt: '',
      plan: 'gratuit',
      billingCycle: 'monthly',
      monthlyMessageCount: 0,
      monthlyResetKey: monthKey,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${userPath} / ${privatePath}`);
  }
}

export async function updateUserPreferences(
  uid: string,
  prefs: {
    displayName?: string;
    theme?: ThemeMode;
    preferredModel?: ModelId;
    defaultLanguage?: string;
    systemPrompt?: string;
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (prefs.displayName !== undefined) clean.displayName = prefs.displayName.slice(0, 100);
    if (prefs.theme !== undefined) clean.theme = prefs.theme;
    if (prefs.preferredModel !== undefined) clean.preferredModel = prefs.preferredModel;
    if (prefs.defaultLanguage !== undefined) clean.defaultLanguage = prefs.defaultLanguage.slice(0, 32);
    if (prefs.systemPrompt !== undefined) clean.systemPrompt = prefs.systemPrompt.slice(0, 1500);
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function incrementUserUsage(
  uid: string,
  currentCount: number,
  currentResetKey: string
): Promise<{ monthlyMessageCount: number; monthlyResetKey: string }> {
  const nowKey = getCurrentMonthKey();
  const nextCount = nowKey === currentResetKey ? currentCount + 1 : 1;
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      monthlyMessageCount: nextCount,
      monthlyResetKey: nowKey,
      updatedAt: serverTimestamp(),
    });
    return { monthlyMessageCount: nextCount, monthlyResetKey: nowKey };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateUserPlan(
  uid: string,
  plan: PlanId,
  billingCycle: BillingCycle
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      plan,
      billingCycle,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchConversations(uid: string): Promise<Conversation[]> {
  const path = `users/${uid}/conversations`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || 'Nouvelle discussion'),
        modelId: (['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-helium-thinking'].includes(
          data.modelId
        )
          ? data.modelId
          : 'gemini-helium') as ModelId,
        useWebSearch: Boolean(data.useWebSearch),
        language: String(data.language || 'Français'),
        messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
        pinned: Boolean(data.pinned),
        createdAt: tsToMs(data.createdAt),
        updatedAt: tsToMs(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createConversationDoc(
  uid: string,
  conv: Conversation
): Promise<void> {
  const path = `users/${uid}/conversations/${conv.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'conversations', conv.id), {
      ownerId: uid,
      title: conv.title.slice(0, 140) || 'Nouvelle discussion',
      modelId: conv.modelId,
      useWebSearch: Boolean(conv.useWebSearch),
      language: conv.language.slice(0, 32),
      messageCount: Math.max(0, Math.min(10000, conv.messageCount)),
      pinned: Boolean(conv.pinned),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateConversationDoc(
  uid: string,
  conversationId: string,
  patch: Partial<Pick<Conversation, 'title' | 'pinned' | 'modelId' | 'useWebSearch' | 'language' | 'messageCount'>>
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.title !== undefined) clean.title = patch.title.slice(0, 140) || 'Nouvelle discussion';
    if (patch.pinned !== undefined) clean.pinned = patch.pinned;
    if (patch.modelId !== undefined) clean.modelId = patch.modelId;
    if (patch.useWebSearch !== undefined) clean.useWebSearch = patch.useWebSearch;
    if (patch.language !== undefined) clean.language = patch.language.slice(0, 32);
    if (patch.messageCount !== undefined) {
      clean.messageCount = Math.max(0, Math.min(10000, patch.messageCount));
    }
    await updateDoc(doc(db, 'users', uid, 'conversations', conversationId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteConversationDoc(
  uid: string,
  conversationId: string
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}`;
  try {
    const msgsQuery = query(
      collection(db, 'users', uid, 'conversations', conversationId, 'messages'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const msgsSnap = await getDocs(msgsQuery);
    const batch = writeBatch(db);
    for (const msgDoc of msgsSnap.docs) {
      batch.delete(msgDoc.ref);
    }
    batch.delete(doc(db, 'users', uid, 'conversations', conversationId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchMessages(
  uid: string,
  conversationId: string
): Promise<ChatMessage[]> {
  const path = `users/${uid}/conversations/${conversationId}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations', conversationId, 'messages'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'asc'),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const titles = Array.isArray(data.citationTitles) ? data.citationTitles : [];
      const urls = Array.isArray(data.citationUrls) ? data.citationUrls : [];
      const citations: Citation[] = [];
      for (let i = 0; i < Math.min(titles.length, urls.length); i++) {
        if (typeof urls[i] === 'string' && typeof titles[i] === 'string') {
          citations.push({ title: titles[i], url: urls[i] });
        }
      }
      return {
        id: d.id,
        conversationId,
        role: data.role === 'user' ? 'user' : 'assistant',
        content: String(data.content || ''),
        modelId: String(data.modelId || 'gemini-helium'),
        attachmentNames: Array.isArray(data.attachmentNames)
          ? data.attachmentNames.map(String).slice(0, 5)
          : [],
        citations,
        createdAt: tsToMs(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveMessageDoc(uid: string, msg: ChatMessage): Promise<void> {
  const path = `users/${uid}/conversations/${msg.conversationId}/messages/${msg.id}`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      conversationId: msg.conversationId,
      role: msg.role,
      content: msg.content.slice(0, 60_000),
      modelId: msg.modelId.slice(0, 64),
      createdAt: serverTimestamp(),
    };
    if (msg.attachmentNames && msg.attachmentNames.length > 0) {
      payload.attachmentNames = msg.attachmentNames.slice(0, 5).map((n) => n.slice(0, 160));
    }
    if (msg.citations && msg.citations.length > 0) {
      const valid = msg.citations.slice(0, 12);
      payload.citationTitles = valid.map((c) => c.title.slice(0, 200));
      payload.citationUrls = valid.map((c) => c.url.slice(0, 500));
    }
    await setDoc(
      doc(db, 'users', uid, 'conversations', msg.conversationId, 'messages', msg.id),
      payload
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteAllConversations(uid: string): Promise<void> {
  const path = `users/${uid}/conversations`;
  try {
    const convs = await fetchConversations(uid);
    for (const conv of convs) {
      await deleteConversationDoc(uid, conv.id);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteMessageDoc(
  uid: string,
  conversationId: string,
  messageId: string
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}/messages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'conversations', conversationId, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
