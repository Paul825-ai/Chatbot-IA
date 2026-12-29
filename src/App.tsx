import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type {
  Attachment,
  BillingCycle,
  ChatMessage,
  Citation,
  Conversation,
  ModelId,
  PlanId,
  ThemeMode,
  UserProfile,
} from './types';
import {
  buildFallbackTitle,
  exportConversationToMarkdown,
  generateSafeId,
} from './utils/chatHelpers';
import {
  canPlanUseModel,
  getCurrentMonthKey,
  getEffectiveUsageCount,
  getRemainingMessages,
} from './utils/plans';
import {
  clearAllGuestData,
  deleteGuestMessages,
  getDefaultGuestProfile,
  loadGuestConversations,
  loadGuestMessages,
  loadGuestProfile,
  saveGuestConversations,
  saveGuestMessages,
  saveGuestProfile,
} from './utils/storage';
import { auth, signOutUser } from './services/firebase';
import {
  createConversationDoc,
  deleteAllConversations,
  deleteConversationDoc,
  ensureUserProfile,
  fetchConversations,
  fetchMessages,
  incrementUserUsage,
  saveMessageDoc,
  updateConversationDoc,
  updateUserPlan,
  updateUserPreferences,
} from './services/firestoreService';
import { generateConversationTitle, streamChatCompletion } from './services/api';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/Sidebar';
import { ChatHeader } from './components/ChatHeader';
import { MessageList } from './components/MessageList';
import { Composer } from './components/Composer';
import { PricingModal } from './components/PricingModal';
import { SettingsModal } from './components/SettingsModal';
import { AuthModal } from './components/AuthModal';
import { VoiceConversationModal } from './components/VoiceConversationModal';

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function VerbeApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile>(() => loadGuestProfile());

  const [conversations, setConversations] = useState<Conversation[]>(() =>
    loadGuestConversations()
  );
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, ChatMessage[]>>({});

  const [activeModelId, setActiveModelId] = useState<ModelId>(() => profile.preferredModel);
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const isAuthenticated = Boolean(firebaseUser);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  // Sync Tailwind v4 `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (profile.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [profile.theme]);

  // Handle checkout return query parameter
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get('checkout');
    const returnedPlan = params.get('plan') as PlanId | null;
    if (checkout === 'success' && returnedPlan && ['premium', 'professionnel'].includes(returnedPlan)) {
      showToast(`Abonnement ${returnedPlan === 'premium' ? 'Premium' : 'Professionnel'} confirmé.`);
      window.history.replaceState({}, '', window.location.pathname);
    } else if (checkout === 'cancel') {
      showToast('Paiement annulé. Votre formule actuelle reste inchangée.');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [showToast]);

  // Subscribe to Firebase Auth changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const loadedProfile = await ensureUserProfile(user);
          setProfile(loadedProfile);
          setActiveModelId(loadedProfile.preferredModel);
          const convs = await fetchConversations(user.uid);
          setConversations(convs);
          setMessagesByConv({});
          setActiveConversationId(null);
        } catch (err) {
          console.error('Failed to load cloud account:', err);
          showToast('Impossible de charger votre espace cloud.');
        }
      } else {
        const guestProf = loadGuestProfile();
        setProfile(guestProf);
        setActiveModelId(guestProf.preferredModel);
        setConversations(loadGuestConversations());
        setMessagesByConv({});
        setActiveConversationId(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [showToast]);

  // Persist guest profile whenever updated
  useEffect(() => {
    if (!authReady || isAuthenticated) return;
    saveGuestProfile(profile);
  }, [profile, authReady, isAuthenticated]);

  // Persist guest conversations list
  useEffect(() => {
    if (!authReady || isAuthenticated) return;
    saveGuestConversations(conversations);
  }, [conversations, authReady, isAuthenticated]);

  const activeConversation = conversations.find((c) => c.id === activeConversationId) ?? null;
  const activeMessages = activeConversationId ? messagesByConv[activeConversationId] ?? [] : [];
  const remainingMessages = getRemainingMessages(
    profile.plan,
    profile.monthlyMessageCount,
    profile.monthlyResetKey
  );
  const quotaExceeded = remainingMessages <= 0;

  const handleSelectConversation = useCallback(
    async (convId: string) => {
      setActiveConversationId(convId);
      const found = conversations.find((c) => c.id === convId);
      if (found) {
        setActiveModelId(canPlanUseModel(profile.plan, found.modelId) ? found.modelId : 'gemini-helium');
        setUseWebSearch(found.useWebSearch);
      }
      if (!messagesByConv[convId]) {
        if (firebaseUser) {
          try {
            const loaded = await fetchMessages(firebaseUser.uid, convId);
            setMessagesByConv((prev) => ({ ...prev, [convId]: loaded }));
          } catch {
            showToast('Erreur de chargement des messages.');
          }
        } else {
          const loaded = loadGuestMessages(convId);
          setMessagesByConv((prev) => ({ ...prev, [convId]: loaded }));
        }
      }
    },
    [conversations, firebaseUser, messagesByConv, profile.plan, showToast]
  );

  const handleNewChat = useCallback(() => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setActiveConversationId(null);
    setActiveModelId(
      canPlanUseModel(profile.plan, profile.preferredModel)
        ? profile.preferredModel
        : 'gemini-helium'
    );
  }, [profile.plan, profile.preferredModel]);

  const handleToggleTheme = useCallback(
    async (theme: ThemeMode) => {
      setProfile((prev) => ({ ...prev, theme }));
      if (firebaseUser) {
        try {
          await updateUserPreferences(firebaseUser.uid, { theme });
        } catch {
          // Non-fatal
        }
      }
    },
    [firebaseUser]
  );

  const handleSelectModel = useCallback(
    async (modelId: ModelId) => {
      setActiveModelId(modelId);
      if (activeConversationId) {
        setConversations((prev) =>
          prev.map((c) => (c.id === activeConversationId ? { ...c, modelId } : c))
        );
        if (firebaseUser) {
          try {
            await updateConversationDoc(firebaseUser.uid, activeConversationId, { modelId });
          } catch {
            // Non-fatal
          }
        }
      }
    },
    [activeConversationId, firebaseUser]
  );

  const handleToggleWebSearch = useCallback(async () => {
    const next = !useWebSearch;
    setUseWebSearch(next);
    if (activeConversationId) {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId ? { ...c, useWebSearch: next } : c
        )
      );
      if (firebaseUser) {
        try {
          await updateConversationDoc(firebaseUser.uid, activeConversationId, {
            useWebSearch: next,
          });
        } catch {
          // Non-fatal
        }
      }
    }
  }, [useWebSearch, activeConversationId, firebaseUser]);

  const handleRenameConversation = useCallback(
    async (convId: string, title: string) => {
      const clean = title.trim().slice(0, 140);
      if (!clean) return;
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, title: clean, updatedAt: Date.now() } : c))
      );
      if (firebaseUser) {
        try {
          await updateConversationDoc(firebaseUser.uid, convId, { title: clean });
        } catch {
          showToast('Impossible de renommer la discussion.');
        }
      }
    },
    [firebaseUser, showToast]
  );

  const handleTogglePin = useCallback(
    async (convId: string) => {
      const target = conversations.find((c) => c.id === convId);
      if (!target) return;
      const pinned = !target.pinned;
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, pinned } : c))
      );
      if (firebaseUser) {
        try {
          await updateConversationDoc(firebaseUser.uid, convId, { pinned });
        } catch {
          showToast('Impossible de modifier l’épinglage.');
        }
      }
    },
    [conversations, firebaseUser, showToast]
  );

  const handleDeleteConversation = useCallback(
    async (convId: string) => {
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      setMessagesByConv((prev) => {
        const copy = { ...prev };
        delete copy[convId];
        return copy;
      });
      if (activeConversationId === convId) {
        setActiveConversationId(null);
      }
      if (firebaseUser) {
        try {
          await deleteConversationDoc(firebaseUser.uid, convId);
        } catch {
          showToast('Erreur lors de la suppression.');
        }
      } else {
        deleteGuestMessages(convId);
      }
    },
    [activeConversationId, firebaseUser, showToast]
  );

  const executeSend = useCallback(
    async (
      promptText: string,
      attachments: Attachment[],
      opts?: { forceWebSearch?: boolean; isRegenerate?: boolean; baseHistory?: ChatMessage[] }
    ) => {
      if (isStreaming) return;
      if (quotaExceeded) {
        setPricingOpen(true);
        return;
      }

      const effectiveWebSearch = opts?.forceWebSearch ?? useWebSearch;
      const now = Date.now();
      let convId = activeConversationId;
      let isNewConversation = false;

      if (!convId) {
        isNewConversation = true;
        convId = generateSafeId('conv');
        const newConv: Conversation = {
          id: convId,
          title: buildFallbackTitle(promptText || attachments[0]?.name || 'Analyse de fichier'),
          modelId: activeModelId,
          useWebSearch: effectiveWebSearch,
          language: profile.defaultLanguage,
          messageCount: 0,
          pinned: false,
          createdAt: now,
          updatedAt: now,
        };
        setConversations((prev) => [newConv, ...prev]);
        setActiveConversationId(convId);
        if (firebaseUser) {
          try {
            await createConversationDoc(firebaseUser.uid, newConv);
          } catch {
            showToast('Impossible de créer la conversation dans le cloud.');
          }
        }
      }

      const existingHistory = opts?.baseHistory ?? (messagesByConv[convId] ?? []);
      const userMsg: ChatMessage = {
        id: generateSafeId('msg'),
        conversationId: convId,
        role: 'user',
        content: promptText,
        modelId: activeModelId,
        attachmentNames: attachments.map((a) => a.name),
        localAttachments: attachments,
        createdAt: now,
      };
      const assistantMsgId = generateSafeId('msg');
      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        conversationId: convId,
        role: 'assistant',
        content: '',
        modelId: activeModelId,
        citations: [],
        createdAt: now + 1,
        isStreaming: true,
      };

      const nextMessages = opts?.isRegenerate
        ? [...existingHistory, assistantPlaceholder]
        : [...existingHistory, userMsg, assistantPlaceholder];

      setMessagesByConv((prev) => ({ ...prev, [convId!]: nextMessages }));
      setIsStreaming(true);

      if (firebaseUser && !opts?.isRegenerate) {
        saveMessageDoc(firebaseUser.uid, userMsg).catch(() => {});
      }

      // Generate smart French title in parallel for new conversations
      if (isNewConversation && promptText.trim()) {
        const targetConvId = convId;
        void generateConversationTitle(promptText, profile.defaultLanguage).then((title) => {
          setConversations((prev) =>
            prev.map((c) => (c.id === targetConvId ? { ...c, title } : c))
          );
          if (firebaseUser) {
            updateConversationDoc(firebaseUser.uid, targetConvId, { title }).catch(() => {});
          }
        });
      }

      // Update usage counter
      const currentMonth = getCurrentMonthKey();
      const nextCount = getEffectiveUsageCount(profile.monthlyMessageCount, profile.monthlyResetKey) + 1;
      setProfile((prev) => ({
        ...prev,
        monthlyMessageCount: nextCount,
        monthlyResetKey: currentMonth,
      }));
      if (firebaseUser) {
        incrementUserUsage(
          firebaseUser.uid,
          profile.monthlyMessageCount,
          profile.monthlyResetKey
        ).catch(() => {});
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      let accumulated = '';
      let citations: Citation[] = [];
      let streamError: string | undefined;

      try {
        await streamChatCompletion({
          modelId: activeModelId,
          message: promptText,
          history: existingHistory
            .filter((m) => !m.error && m.content.trim())
            .map((m) => ({ role: m.role, content: m.content })),
          attachments,
          useWebSearch: effectiveWebSearch,
          language: profile.defaultLanguage,
          systemPrompt: profile.systemPrompt,
          signal: controller.signal,
          onDelta: (chunk) => {
            accumulated += chunk;
            const snapshot = accumulated;
            setMessagesByConv((prev) => {
              const list = prev[convId!] ?? [];
              return {
                ...prev,
                [convId!]: list.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: snapshot } : m
                ),
              };
            });
          },
          onCitations: (foundCitations) => {
            citations = foundCitations;
            setMessagesByConv((prev) => {
              const list = prev[convId!] ?? [];
              return {
                ...prev,
                [convId!]: list.map((m) =>
                  m.id === assistantMsgId ? { ...m, citations: foundCitations } : m
                ),
              };
            });
          },
        });
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          streamError =
            err instanceof Error ? err.message : 'Erreur de génération de la réponse.';
        }
      } finally {
        setIsStreaming(false);
        abortControllerRef.current = null;

        const finalAssistant: ChatMessage = {
          id: assistantMsgId,
          conversationId: convId,
          role: 'assistant',
          content: accumulated,
          modelId: activeModelId,
          citations,
          createdAt: now + 1,
          isStreaming: false,
          error: streamError,
        };

        let finalConversationMessages: ChatMessage[] = [];
        setMessagesByConv((prev) => {
          const list = prev[convId!] ?? [];
          const updated = list.map((m) => (m.id === assistantMsgId ? finalAssistant : m));
          finalConversationMessages = updated;
          return { ...prev, [convId!]: updated };
        });

        setConversations((prev) =>
          prev
            .map((c) =>
              c.id === convId
                ? {
                    ...c,
                    messageCount: Math.max(c.messageCount, finalConversationMessages.length),
                    updatedAt: Date.now(),
                  }
                : c
            )
            .sort((a, b) => b.updatedAt - a.updatedAt)
        );

        if (firebaseUser) {
          if (!streamError && finalAssistant.content) {
            saveMessageDoc(firebaseUser.uid, finalAssistant).catch(() => {});
          }
          updateConversationDoc(firebaseUser.uid, convId, {
            messageCount: Math.max(1, finalConversationMessages.length),
          }).catch(() => {});
        } else {
          saveGuestMessages(convId, finalConversationMessages);
        }
      }
    },
    [
      isStreaming,
      quotaExceeded,
      useWebSearch,
      activeConversationId,
      activeModelId,
      profile.defaultLanguage,
      profile.systemPrompt,
      profile.monthlyMessageCount,
      profile.monthlyResetKey,
      messagesByConv,
      firebaseUser,
      showToast,
    ]
  );

  const handleRegenerateLast = useCallback(() => {
    if (!activeConversationId || isStreaming) return;
    const msgs = messagesByConv[activeConversationId] ?? [];
    const lastUserIdx = [...msgs].map((m, i) => (m.role === 'user' ? i : -1)).filter((i) => i >= 0).pop();
    if (lastUserIdx === undefined) return;
    const lastUser = msgs[lastUserIdx];
    const baseHistory = msgs.slice(0, lastUserIdx + 1);
    void executeSend(lastUser.content, lastUser.localAttachments ?? [], {
      isRegenerate: true,
      baseHistory,
    });
  }, [activeConversationId, isStreaming, messagesByConv, executeSend]);

  const handleSavePreferences = useCallback(
    async (prefs: {
      displayName: string;
      theme: ThemeMode;
      preferredModel: ModelId;
      defaultLanguage: string;
      systemPrompt: string;
    }) => {
      setProfile((prev) => ({ ...prev, ...prefs }));
      setActiveModelId(prefs.preferredModel);
      if (firebaseUser) {
        try {
          await updateUserPreferences(firebaseUser.uid, prefs);
          showToast('Paramètres sauvegardés dans votre compte.');
        } catch {
          showToast('Impossible de sauvegarder vos paramètres.');
        }
      } else {
        showToast('Préférences enregistrées localement.');
      }
    },
    [firebaseUser, showToast]
  );

  const handleChangePlanPreview = useCallback(
    async (planId: PlanId, billingCycle: BillingCycle) => {
      setProfile((prev) => ({
        ...prev,
        plan: planId,
        billingCycle,
        preferredModel: canPlanUseModel(planId, prev.preferredModel)
          ? prev.preferredModel
          : 'gemini-helium',
      }));
      if (!canPlanUseModel(planId, activeModelId)) {
        setActiveModelId('gemini-helium');
      }
      if (firebaseUser) {
        try {
          await updateUserPlan(firebaseUser.uid, planId, billingCycle);
        } catch {
          showToast('Impossible de mettre à jour la formule.');
        }
      }
    },
    [activeModelId, firebaseUser, showToast]
  );

  const handleExportActiveConversation = useCallback(() => {
    if (!activeConversation) return;
    const md = exportConversationToMarkdown(activeConversation, activeMessages);
    const safeName = activeConversation.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    downloadTextFile(`${safeName || 'conversation'}.md`, md, 'text/markdown;charset=utf-8');
    showToast('Conversation exportée en Markdown.');
  }, [activeConversation, activeMessages, showToast]);

  const handleExportAllData = useCallback(() => {
    const payload = {
      exportedAt: new Date().toISOString(),
      plan: profile.plan,
      conversations: conversations.map((c) => ({
        ...c,
        messages: messagesByConv[c.id] ?? (firebaseUser ? [] : loadGuestMessages(c.id)),
      })),
    };
    downloadTextFile(
      'verbe-historique.json',
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    showToast('Historique exporté au format JSON.');
  }, [profile.plan, conversations, messagesByConv, firebaseUser, showToast]);

  const handleDeleteAllHistory = useCallback(async () => {
    setConversations([]);
    setMessagesByConv({});
    setActiveConversationId(null);
    if (firebaseUser) {
      try {
        await deleteAllConversations(firebaseUser.uid);
        showToast('Historique supprimé définitivement.');
      } catch {
        showToast('Erreur lors de la suppression complète.');
      }
    } else {
      clearAllGuestData();
      showToast('Historique local effacé.');
    }
  }, [firebaseUser, showToast]);

  const handleVoiceExchangeComplete = useCallback(
    async (userText: string, assistantText: string) => {
      if (!userText.trim() || !assistantText.trim()) return;
      const now = Date.now();
      const convId = generateSafeId('conv');
      const conv: Conversation = {
        id: convId,
        title: `Vocal · ${buildFallbackTitle(userText)}`.slice(0, 140),
        modelId: activeModelId,
        useWebSearch: false,
        language: profile.defaultLanguage,
        messageCount: 2,
        pinned: false,
        createdAt: now,
        updatedAt: now,
      };
      const uMsg: ChatMessage = {
        id: generateSafeId('msg'),
        conversationId: convId,
        role: 'user',
        content: userText,
        modelId: activeModelId,
        createdAt: now,
      };
      const aMsg: ChatMessage = {
        id: generateSafeId('msg'),
        conversationId: convId,
        role: 'assistant',
        content: assistantText,
        modelId: activeModelId,
        createdAt: now + 1,
      };
      setConversations((prev) => [conv, ...prev]);
      setMessagesByConv((prev) => ({ ...prev, [convId]: [uMsg, aMsg] }));
      if (firebaseUser) {
        try {
          await createConversationDoc(firebaseUser.uid, conv);
          await saveMessageDoc(firebaseUser.uid, uMsg);
          await saveMessageDoc(firebaseUser.uid, aMsg);
        } catch {
          // non-fatal
        }
      } else {
        saveGuestMessages(convId, [uMsg, aMsg]);
      }
    },
    [activeModelId, profile.defaultLanguage, firebaseUser]
  );

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        isOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        conversations={conversations}
        activeConversationId={activeConversationId}
        profile={profile}
        isAuthenticated={isAuthenticated}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onTogglePinConversation={handleTogglePin}
        onDeleteConversation={handleDeleteConversation}
        onToggleTheme={handleToggleTheme}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenPricing={() => setPricingOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
      />

      <main className="flex-1 flex flex-col min-w-0 h-full bg-white dark:bg-slate-950">
        <ChatHeader
          activeModelId={activeModelId}
          activePlan={profile.plan}
          useWebSearch={useWebSearch}
          hasActiveMessages={activeMessages.length > 0}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          onSelectModel={handleSelectModel}
          onToggleWebSearch={handleToggleWebSearch}
          onOpenVoiceMode={() => setVoiceOpen(true)}
          onExportConversation={handleExportActiveConversation}
          onDeleteConversation={() => {
            if (activeConversationId) {
              void handleDeleteConversation(activeConversationId);
            }
          }}
          onOpenPricing={() => setPricingOpen(true)}
        />

        <MessageList
          messages={activeMessages}
          isStreaming={isStreaming}
          onSelectPrompt={(prompt, web) => {
            if (web) setUseWebSearch(true);
            void executeSend(prompt, [], { forceWebSearch: Boolean(web) });
          }}
          onRegenerateLast={handleRegenerateLast}
        />

        <Composer
          isStreaming={isStreaming}
          maxAttachments={profile.plan === 'gratuit' ? 2 : 5}
          useWebSearch={useWebSearch}
          quotaExceeded={quotaExceeded}
          onToggleWebSearch={handleToggleWebSearch}
          onSend={(text, attachments) => void executeSend(text, attachments)}
          onStopStreaming={() => abortControllerRef.current?.abort()}
          onOpenPricing={() => setPricingOpen(true)}
        />
      </main>

      {/* Modals */}
      <PricingModal
        isOpen={pricingOpen}
        onClose={() => setPricingOpen(false)}
        profile={profile}
        onChangePlanPreview={handleChangePlanPreview}
      />
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        profile={profile}
        isAuthenticated={isAuthenticated}
        onSavePreferences={handleSavePreferences}
        onExportAllData={handleExportAllData}
        onDeleteAllHistory={handleDeleteAllHistory}
        onSignIn={() => setAuthOpen(true)}
        onSignOut={() => void signOutUser()}
      />
      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
      <VoiceConversationModal
        isOpen={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        modelId={activeModelId}
        language={profile.defaultLanguage}
        systemPrompt={profile.systemPrompt}
        onExchangeComplete={handleVoiceExchangeComplete}
      />

      {/* Non-blocking subtle toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <VerbeApp />
    </ErrorBoundary>
  );
}
