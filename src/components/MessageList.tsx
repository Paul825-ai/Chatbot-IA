import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  RefreshCw,
  Square,
  Volume2,
  PenLine,
} from 'lucide-react';
import type { ChatMessage } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MessageListProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  onSelectPrompt: (prompt: string, enableWebSearch?: boolean) => void;
  onRegenerateLast: () => void;
}

const STARTER_PROMPTS = [
  {
    icon: PenLine,
    title: 'Rédiger un email professionnel',
    subtitle: 'Proposition commerciale ou relance client claire',
    prompt:
      'Rédige un email professionnel et concis pour proposer une démonstration de notre outil SaaS à un directeur opérationnel.',
    web: false,
  },
  {
    icon: Code2,
    title: 'Déboguer ou écrire du code',
    subtitle: 'Architecture, TypeScript, Python ou SQL',
    prompt:
      'Écris une fonction TypeScript sécurisée qui valide une adresse email et limite le nombre de requêtes par minute (rate limiter en mémoire), puis explique les cas limites.',
    web: false,
  },
  {
    icon: Globe,
    title: 'Rechercher sur Internet',
    subtitle: 'Actualités vérifiées avec sources citées',
    prompt:
      'Quelles sont les grandes tendances actuelles de l’intelligence artificielle en entreprise en 2026 ? Cite tes sources.',
    web: true,
  },
  {
    icon: FileText,
    title: 'Analyser ou traduire un texte',
    subtitle: 'Synthèse de rapport PDF, Word ou image',
    prompt:
      'Propose une méthode structurée en 5 étapes pour analyser un contrat commercial ou un rapport annuel PDF de 30 pages.',
    web: false,
  },
];

function MessageActions({
  content,
  isLastAssistant,
  isStreaming,
  onRegenerate,
}: {
  content: string;
  isLastAssistant: boolean;
  isStreaming: boolean;
  onRegenerate: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    return () => {
      if (speaking && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [speaking]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSpeak = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = content.replace(/```[\s\S]*?```/g, ' bloc de code ').replace(/[#*`>_]/g, '');
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = 'fr-FR';
    utterance.rate = 1.02;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  if (isStreaming || !content) return null;

  return (
    <div className="flex items-center gap-1 mt-2 text-slate-500 dark:text-slate-400">
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copier la réponse"
        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-slate-100 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
      >
        {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
        <span>{copied ? 'Copié' : 'Copier'}</span>
      </button>

      {typeof window !== 'undefined' && 'speechSynthesis' in window && (
        <button
          type="button"
          onClick={handleSpeak}
          aria-label={speaking ? 'Arrêter la lecture vocale' : 'Écouter la réponse'}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-slate-100 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
        >
          {speaking ? <Square className="w-3 h-3" /> : <Volume2 className="w-3.5 h-3.5" />}
          <span>{speaking ? 'Arrêter' : 'Écouter'}</span>
        </button>
      )}

      {isLastAssistant && (
        <button
          type="button"
          onClick={onRegenerate}
          aria-label="Régénérer la réponse"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-slate-100 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Régénérer</span>
        </button>
      )}
    </div>
  );
}

export function MessageList({
  messages,
  isStreaming,
  onSelectPrompt,
  onRegenerateLast,
}: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth', block: 'end' });
  }, [messages.length, isStreaming, messages[messages.length - 1]?.content]);

  if (messages.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto px-4 py-10 sm:py-16 flex flex-col items-center justify-center">
        <div className="w-full max-w-2xl mx-auto">
          <div className="text-center mb-10">
            <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-50 text-balance mb-3">
              Comment puis-je vous aider aujourd’hui ?
            </h1>
            <p className="text-sm sm:text-[15px] text-slate-500 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
              Posez une question, joignez un PDF, un document Word ou une image, activez la recherche web ou dictez votre demande à la voix.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STARTER_PROMPTS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => onSelectPrompt(item.prompt, item.web)}
                  className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 transition-colors group"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-0.5">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const lastAssistantIdx = [...messages]
    .map((m, idx) => (m.role === 'assistant' ? idx : -1))
    .filter((i) => i >= 0)
    .pop();

  return (
    <div className="flex-1 overflow-y-auto px-4 lg:px-8 py-6">
      <div className="max-w-3xl mx-auto space-y-7 pb-6">
        {messages.map((msg, idx) => {
          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="flex flex-col items-end">
                {/* Attachments preview */}
                {(msg.localAttachments?.length || msg.attachmentNames?.length) ? (
                  <div className="flex flex-wrap justify-end gap-2 mb-2 max-w-[85%]">
                    {msg.localAttachments?.length
                      ? msg.localAttachments.map((att) =>
                          att.kind === 'image' && att.previewUrl ? (
                            <img
                              key={att.id}
                              src={att.previewUrl}
                              alt={att.name}
                              className="w-24 h-24 object-cover rounded-lg border border-slate-200 dark:border-slate-800"
                            />
                          ) : (
                            <div
                              key={att.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                            >
                              <FileText className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate max-w-[180px]">{att.name}</span>
                            </div>
                          )
                        )
                      : msg.attachmentNames?.map((name, i) => (
                          <div
                            key={`${name}-${i}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-300"
                          >
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate max-w-[180px]">{name}</span>
                          </div>
                        ))}
                  </div>
                ) : null}

                {msg.content && (
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm px-4 py-3 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                    {msg.content}
                  </div>
                )}
              </div>
            );
          }

          return (
            <div key={msg.id} className="flex items-start gap-3.5">
              <div
                aria-hidden="true"
                className="w-7 h-7 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-display font-bold flex items-center justify-center shrink-0 mt-0.5"
              >
                V
              </div>

              <div className="min-w-0 flex-1">
                {msg.error ? (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-medium mb-0.5">Impossible de générer la réponse</p>
                      <p className="text-xs leading-relaxed opacity-90">{msg.error}</p>
                    </div>
                  </div>
                ) : msg.isStreaming && !msg.content ? (
                  <div className="flex items-center gap-1.5 py-2 text-sm text-slate-500 dark:text-slate-400">
                    <span>Rédaction en cours</span>
                    <span className="inline-flex gap-1" aria-hidden="true">
                      <span className="w-1 h-1 rounded-full bg-current animate-bounce" />
                      <span className="w-1 h-1 rounded-full bg-current animate-bounce [animation-delay:120ms]" />
                      <span className="w-1 h-1 rounded-full bg-current animate-bounce [animation-delay:240ms]" />
                    </span>
                  </div>
                ) : (
                  <MarkdownRenderer content={msg.content} />
                )}

                {/* Grounded web citations */}
                {msg.citations && msg.citations.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                      Sources web consultées
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                      {msg.citations.map((cit, i) => (
                        <a
                          key={`${cit.url}-${i}`}
                          href={cit.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline max-w-[260px]"
                        >
                          <span className="truncate">{cit.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {!msg.error && (
                  <MessageActions
                    content={msg.content}
                    isLastAssistant={idx === lastAssistantIdx}
                    isStreaming={Boolean(msg.isStreaming)}
                    onRegenerate={onRegenerateLast}
                  />
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
