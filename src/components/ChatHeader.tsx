import { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  ChevronDown,
  Download,
  Globe,
  Lock,
  Menu,
  Trash2,
} from 'lucide-react';
import type { ModelId, PlanId } from '../types';
import { canPlanUseModel, getModelById, MODELS } from '../utils/plans';

interface ChatHeaderProps {
  activeModelId: ModelId;
  activePlan: PlanId;
  useWebSearch: boolean;
  hasActiveMessages: boolean;
  onOpenMobileSidebar: () => void;
  onSelectModel: (modelId: ModelId) => void;
  onToggleWebSearch: () => void;
  onOpenVoiceMode: () => void;
  onExportConversation: () => void;
  onDeleteConversation: () => void;
  onOpenPricing: () => void;
}

export function ChatHeader({
  activeModelId,
  activePlan,
  useWebSearch,
  hasActiveMessages,
  onOpenMobileSidebar,
  onSelectModel,
  onToggleWebSearch,
  onOpenVoiceMode,
  onExportConversation,
  onDeleteConversation,
  onOpenPricing,
}: ChatHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const currentModel = getModelById(activeModelId);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <header className="h-14 shrink-0 flex items-center justify-between gap-4 px-4 lg:px-6 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-sm">
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Ouvrir le menu des discussions"
          className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Model selector */}
        <div ref={dropdownRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-label="Choisir le modèle d'intelligence artificielle"
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <span className="font-display font-semibold">{currentModel.label}</span>
            <ChevronDown className="w-4 h-4 text-slate-500" />
          </button>

          {menuOpen && (
            <div className="absolute left-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg p-1.5 z-40">
              {MODELS.map((model) => {
                const allowed = canPlanUseModel(activePlan, model.id);
                const selected = model.id === activeModelId;
                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      if (allowed) {
                        onSelectModel(model.id);
                      } else {
                        onOpenPricing();
                      }
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
                      selected
                        ? 'bg-slate-100 dark:bg-slate-800'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {model.label}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 whitespace-nowrap shrink-0">
                        {!allowed && <Lock className="w-3 h-3" />}
                        {allowed ? model.speedLabel : 'Premium'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                      {model.description}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleWebSearch}
          aria-pressed={useWebSearch}
          aria-label="Activer ou désactiver la recherche web"
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            useWebSearch
              ? 'bg-blue-600 text-white'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
          }`}
        >
          <Globe className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Web</span>
        </button>

        <button
          type="button"
          onClick={onOpenVoiceMode}
          aria-label="Ouvrir le mode conversation vocale"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0"
        >
          <AudioLines className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Voix</span>
        </button>

        {hasActiveMessages && (
          <>
            <button
              type="button"
              onClick={onExportConversation}
              aria-label="Exporter la conversation en Markdown"
              className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors shrink-0"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onDeleteConversation}
              aria-label="Supprimer cette conversation"
              className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </>
        )}
      </div>
    </header>
  );
}
