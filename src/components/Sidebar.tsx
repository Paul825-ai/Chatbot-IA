import { useMemo, useState } from 'react';
import {
  Check,
  CreditCard,
  LogIn,
  MessageSquare,
  Moon,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation, ThemeMode, UserProfile } from '../types';
import { groupConversationsByDate } from '../utils/chatHelpers';
import { getEffectiveUsageCount, getPlanById, getUsagePercentage } from '../utils/plans';

interface SidebarProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  profile: UserProfile;
  isAuthenticated: boolean;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onTogglePinConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onToggleTheme: (theme: ThemeMode) => void;
  onOpenSettings: () => void;
  onOpenPricing: () => void;
  onOpenAuth: () => void;
}

export function Sidebar({
  isOpen,
  onCloseMobile,
  conversations,
  activeConversationId,
  profile,
  isAuthenticated,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onTogglePinConversation,
  onDeleteConversation,
  onToggleTheme,
  onOpenSettings,
  onOpenPricing,
  onOpenAuth,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, searchQuery]);

  const grouped = useMemo(() => groupConversationsByDate(filtered), [filtered]);
  const plan = getPlanById(profile.plan);
  const usedCount = getEffectiveUsageCount(profile.monthlyMessageCount, profile.monthlyResetKey);
  const usagePct = getUsagePercentage(profile.plan, profile.monthlyMessageCount, profile.monthlyResetKey);

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setDraftTitle(conv.title);
  };

  const commitRename = (id: string) => {
    const cleaned = draftTitle.trim();
    if (cleaned) {
      onRenameConversation(id, cleaned);
    }
    setEditingId(null);
    setDraftTitle('');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full w-[272px] bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 select-none">
      {/* Brand row */}
      <div className="flex items-center justify-between px-4 h-16 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left group whitespace-nowrap shrink-0"
          aria-label="Accueil Verbe"
        >
          <span className="w-7 h-7 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-display font-bold text-sm flex items-center justify-center">
            V
          </span>
          <span className="text-[17px] font-display font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Verbe
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fermer le panneau latéral"
          className="lg:hidden p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary New Chat button */}
      <div className="px-3 pb-3 space-y-2.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Nouvelle discussion</span>
        </button>

        {/* Search input */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher…"
            aria-label="Rechercher dans l'historique des conversations"
            className="w-full pl-8 pr-3 py-2 text-xs rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
          />
        </div>
      </div>

      {/* Scrollable conversation history */}
      <nav
        aria-label="Historique des conversations"
        className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-5"
      >
        {grouped.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <MessageSquare className="w-5 h-5 text-slate-400 mx-auto mb-2" />
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {searchQuery.trim()
                ? 'Aucune conversation trouvée.'
                : 'Vos discussions enregistrées apparaîtront ici.'}
            </p>
          </div>
        ) : (
          grouped.map((group) => (
            <div key={group.label}>
              <h2 className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {group.label}
              </h2>
              <ul className="space-y-0.5">
                {group.items.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  const isEditing = editingId === conv.id;

                  return (
                    <li
                      key={conv.id}
                      className={`group relative flex items-center rounded-lg transition-colors ${
                        isActive
                          ? 'bg-slate-200/80 dark:bg-slate-800 text-slate-900 dark:text-slate-50'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            commitRename(conv.id);
                          }}
                          className="flex items-center w-full gap-1 px-2 py-1.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={draftTitle}
                            onChange={(e) => setDraftTitle(e.target.value)}
                            onBlur={() => commitRename(conv.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                setEditingId(null);
                                setDraftTitle('');
                              }
                            }}
                            aria-label="Nouveau titre de la conversation"
                            className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-white dark:bg-slate-950 border border-blue-600 text-slate-900 dark:text-slate-100 focus:outline-none"
                          />
                          <button
                            type="submit"
                            aria-label="Valider le titre"
                            className="p-1 text-blue-600 dark:text-blue-400"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectConversation(conv.id);
                              onCloseMobile();
                            }}
                            className="flex-1 min-w-0 text-left px-2.5 py-2 text-[13px] flex items-center gap-2"
                          >
                            {conv.pinned && (
                              <Pin className="w-3 h-3 shrink-0 text-blue-600 dark:text-blue-400" />
                            )}
                            <span className="truncate font-medium">{conv.title}</span>
                          </button>

                          <div
                            className={`flex items-center gap-0.5 pr-1 shrink-0 ${
                              isActive
                                ? 'opacity-90'
                                : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                            } transition-opacity`}
                          >
                            <button
                              type="button"
                              onClick={() => onTogglePinConversation(conv.id)}
                              aria-label={`${conv.pinned ? 'Désépingler' : 'Épingler'} « ${conv.title} »`}
                              className="p-0.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-300/60 dark:hover:bg-slate-700"
                            >
                              <Pin className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => startRename(conv)}
                              aria-label={`Renommer « ${conv.title} »`}
                              className="p-0.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-300/60 dark:hover:bg-slate-700"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteConversation(conv.id)}
                              aria-label={`Supprimer « ${conv.title} »`}
                              className="p-0.5 rounded text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </nav>

      {/* Bottom quota & account controls */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
        {/* Quota meter */}
        <button
          type="button"
          onClick={() => {
            onOpenPricing();
            onCloseMobile();
          }}
          className="w-full text-left p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
        >
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-medium text-slate-900 dark:text-slate-100">
              Formule {plan.name}
            </span>
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              {usedCount} / {plan.monthlyMessageLimit}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                usagePct >= 90 ? 'bg-amber-600' : 'bg-blue-600'
              }`}
              style={{ width: `${usagePct}%` }}
            />
          </div>
        </button>

        {/* Utility buttons row */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              onOpenPricing();
              onCloseMobile();
            }}
            className="flex-1 flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <CreditCard className="w-3.5 h-3.5 shrink-0" />
            <span>Abonnements</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleTheme(profile.theme === 'dark' ? 'light' : 'dark')}
            aria-label={profile.theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
            className="p-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            {profile.theme === 'dark' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            aria-label="Ouvrir les paramètres"
            className="p-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>

        {/* Account block */}
        {isAuthenticated ? (
          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors text-left"
          >
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {profile.displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                {profile.displayName}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {profile.email || 'Synchronisé'}
              </div>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onOpenAuth();
              onCloseMobile();
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5 shrink-0" />
            <span>Se connecter / Synchroniser</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block h-full shrink-0">{sidebarContent}</aside>

      {/* Mobile overlay drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
}
