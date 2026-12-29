import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square, Volume2, X } from 'lucide-react';
import type { ModelId } from '../types';
import { streamChatCompletion } from '../services/api';

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceConversationModalProps {
  isOpen: boolean;
  onClose: () => void;
  modelId: ModelId;
  language: string;
  systemPrompt?: string;
  onExchangeComplete?: (userText: string, assistantText: string) => void;
}

type VoicePhase = 'idle' | 'listening' | 'thinking' | 'speaking';

export function VoiceConversationModal({
  isOpen,
  onClose,
  modelId,
  language,
  systemPrompt,
  onExchangeComplete,
}: VoiceConversationModalProps) {
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [transcript, setTranscript] = useState('');
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const transcriptRef = useRef('');

  useEffect(() => {
    if (!isOpen) {
      recognitionRef.current?.stop();
      abortRef.current?.abort();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setPhase('idle');
      setTranscript('');
      setReply('');
      setError(null);
      transcriptRef.current = '';
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const stopAll = () => {
    recognitionRef.current?.stop();
    abortRef.current?.abort();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPhase('idle');
  };

  const sendVoicePrompt = async (spokenText: string) => {
    const cleaned = spokenText.trim();
    if (!cleaned) {
      setPhase('idle');
      return;
    }

    setPhase('thinking');
    setReply('');
    setError(null);
    const controller = new AbortController();
    abortRef.current = controller;

    let fullReply = '';
    try {
      await streamChatCompletion({
        modelId,
        message: cleaned,
        history: [],
        attachments: [],
        useWebSearch: false,
        language,
        systemPrompt: [
          systemPrompt || '',
          'Mode conversation vocale : réponds de façon concise, naturelle et fluide, sans markdown complexe ni blocs de code.',
        ]
          .filter(Boolean)
          .join('\n'),
        signal: controller.signal,
        onDelta: (chunk) => {
          fullReply += chunk;
          setReply(fullReply);
        },
        onCitations: () => {},
      });

      onExchangeComplete?.(cleaned, fullReply);

      if (typeof window !== 'undefined' && 'speechSynthesis' in window && fullReply) {
        setPhase('speaking');
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(fullReply);
        utterance.lang = 'fr-FR';
        utterance.rate = 1.04;
        utterance.onend = () => setPhase('idle');
        utterance.onerror = () => setPhase('idle');
        window.speechSynthesis.speak(utterance);
      } else {
        setPhase('idle');
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError(err instanceof Error ? err.message : 'Erreur lors du dialogue vocal.');
      }
      setPhase('idle');
    }
  };

  const startListening = () => {
    setError(null);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    const SpeechCtor =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (typeof SpeechCtor !== 'function') {
      setError(
        'La reconnaissance vocale n’est pas disponible dans ce navigateur. Utilisez Chrome, Edge ou Safari.'
      );
      return;
    }

    try {
      const recognition = new (SpeechCtor as new () => SpeechRecognitionInstance)();
      recognition.lang = 'fr-FR';
      recognition.continuous = false;
      recognition.interimResults = true;
      transcriptRef.current = '';
      setTranscript('');
      setReply('');

      recognition.onresult = (event) => {
        let text = '';
        for (let i = 0; i < event.results.length; i++) {
          text += event.results[i][0].transcript;
        }
        transcriptRef.current = text;
        setTranscript(text);
      };

      recognition.onerror = (event) => {
        setPhase('idle');
        if (event.error === 'not-allowed') {
          setError('Autorisez l’accès au microphone pour utiliser le mode vocal.');
        } else if (event.error !== 'no-speech') {
          setError('Impossible de capter votre voix. Réessayez.');
        }
      };

      recognition.onend = () => {
        const finalText = transcriptRef.current.trim();
        if (finalText) {
          void sendVoicePrompt(finalText);
        } else {
          setPhase('idle');
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      setPhase('listening');
    } catch {
      setError('Impossible de démarrer le microphone.');
      setPhase('idle');
    }
  };

  const phaseLabel =
    phase === 'listening'
      ? 'Je vous écoute…'
      : phase === 'thinking'
      ? 'Réflexion en cours…'
      : phase === 'speaking'
      ? 'Verbe répond à voix haute…'
      : 'Appuyez sur le microphone pour parler';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 text-center">
        <div className="flex items-center justify-between mb-6">
          <h2
            id="voice-modal-title"
            className="text-base font-display font-semibold text-slate-900 dark:text-slate-50"
          >
            Conversation vocale
          </h2>
          <button
            type="button"
            onClick={() => {
              stopAll();
              onClose();
            }}
            aria-label="Fermer le mode vocal"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="py-6 flex flex-col items-center">
          <button
            type="button"
            onClick={phase === 'idle' ? startListening : stopAll}
            aria-label={phase === 'idle' ? 'Démarrer la prise de parole' : 'Arrêter'}
            className={`w-24 h-24 rounded-full flex items-center justify-center transition-all duration-200 ${
              phase === 'listening'
                ? 'bg-red-600 text-white scale-105'
                : phase === 'speaking'
                ? 'bg-blue-600 text-white'
                : phase === 'thinking'
                ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                : 'bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white'
            }`}
          >
            {phase === 'thinking' ? (
              <Loader2 className="w-8 h-8 animate-spin" />
            ) : phase === 'listening' ? (
              <Square className="w-7 h-7 fill-current" />
            ) : phase === 'speaking' ? (
              <Volume2 className="w-8 h-8" />
            ) : (
              <Mic className="w-8 h-8" />
            )}
          </button>

          <p className="mt-5 text-sm font-medium text-slate-800 dark:text-slate-200">
            {phaseLabel}
          </p>
        </div>

        {error && (
          <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 text-left">
            {error}
          </div>
        )}

        {(transcript || reply) && (
          <div className="mt-2 space-y-3 text-left max-h-56 overflow-y-auto px-1">
            {transcript && (
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-200">
                <span className="block text-[11px] font-medium text-slate-500 mb-1">Vous</span>
                {transcript}
              </div>
            )}
            {reply && (
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                <span className="block text-[11px] font-medium text-blue-600 dark:text-blue-400 mb-1">
                  Verbe
                </span>
                {reply}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
