import { useEffect, useState } from 'react';
import { Download, LogIn, LogOut, Moon, Sun, Trash2, X } from 'lucide-react';
import type { ModelId, ThemeMode, UserProfile } from '../types';
import { canPlanUseModel, LANGUAGES, MODELS } from '../utils/plans';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile;
  isAuthenticated: boolean;
  onSavePreferences: (prefs: {
    displayName: string;
    theme: ThemeMode;
    preferredModel: ModelId;
    defaultLanguage: string;
    systemPrompt: string;
  }) => void;
  onExportAllData: () => void;
  onDeleteAllHistory: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function SettingsModal({
  isOpen,
  onClose,
  profile,
  isAuthenticated,
  onSavePreferences,
  onExportAllData,
  onDeleteAllHistory,
  onSignIn,
  onSignOut,
}: SettingsModalProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [theme, setTheme] = useState<ThemeMode>(profile.theme);
  const [preferredModel, setPreferredModel] = useState<ModelId>(profile.preferredModel);
  const [defaultLanguage, setDefaultLanguage] = useState(profile.defaultLanguage);
  const [systemPrompt, setSystemPrompt] = useState(profile.systemPrompt);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDisplayName(profile.displayName);
      setTheme(profile.theme);
      setPreferredModel(profile.preferredModel);
      setDefaultLanguage(profile.defaultLanguage);
      setSystemPrompt(profile.systemPrompt);
      setConfirmClear(false);
    }
  }, [isOpen, profile]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSavePreferences({
      displayName: displayName.trim() || 'Utilisateur',
      theme,
      preferredModel,
      defaultLanguage,
      systemPrompt: systemPrompt.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-950 z-10">
          <h2
            id="settings-modal-title"
            className="text-lg font-display font-semibold text-slate-900 dark:text-slate-50"
          >
            Paramètres du compte
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les paramètres"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-6">
          {/* Account connection status */}
          <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAuthenticated ? 'Compte synchronisé dans le cloud' : 'Mode invité local'}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {isAuthenticated
                  ? profile.email || 'Historique sauvegardé sur tous vos appareils.'
                  : 'Connectez-vous avec Google pour sauvegarder votre historique dans le cloud.'}
              </p>
            </div>
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => {
                  onSignOut();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Déconnexion
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSignIn();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                Se connecter
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-display-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Nom affiché
              </label>
              <input
                id="settings-display-name"
                type="text"
                maxLength={100}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="settings-language"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Langue de réponse par défaut
              </label>
              <select
                id="settings-language"
                value={defaultLanguage}
                onChange={(e) => setDefaultLanguage(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-model"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Modèle IA par défaut
              </label>
              <select
                id="settings-model"
                value={preferredModel}
                onChange={(e) => setPreferredModel(e.target.value as ModelId)}
                className="w-full px-3.5 py-2 rounded-lg text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
              >
                {MODELS.map((m) => (
                  <option
                    key={m.id}
                    value={m.id}
                    disabled={!canPlanUseModel(profile.plan, m.id)}
                  >
                    {m.label}
                    {!canPlanUseModel(profile.plan, m.id) ? ' (Premium)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Apparence
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    theme === 'light'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  Clair
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    theme === 'dark'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  Sombre
                </button>
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="settings-system-prompt"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Instructions personnalisées (contexte global)
            </label>
            <textarea
              id="settings-system-prompt"
              rows={3}
              maxLength={1500}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Exemple : Je suis développeur full-stack TypeScript. Privilégie des réponses directes avec des exemples prêts à l’emploi."
              className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 resize-none"
            />
            <div className="text-right text-[11px] text-slate-400 mt-1 tabular-nums">
              {systemPrompt.length} / 1500
            </div>
          </div>

          {/* Data management */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Confidentialité et données
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onExportAllData}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Exporter l’historique (JSON)
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Supprimer tout l’historique
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteAllHistory();
                      setConfirmClear(false);
                      onClose();
                    }}
                    className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium transition-colors"
                  >
                    Confirmer la suppression
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-3 py-2 rounded-lg text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Annuler
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors"
            >
              Enregistrer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
