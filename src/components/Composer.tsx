import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  ArrowUp,
  FileText,
  Globe,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Square,
  X,
} from 'lucide-react';
import type { Attachment } from '../types';
import {
  ACCEPTED_EXTENSIONS,
  formatFileSize,
  generateSafeId,
  validateAttachmentFile,
} from '../utils/chatHelpers';
import { parseWordDocument } from '../services/api';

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

interface ComposerProps {
  isStreaming: boolean;
  maxAttachments: number;
  useWebSearch: boolean;
  quotaExceeded: boolean;
  onToggleWebSearch: () => void;
  onSend: (text: string, attachments: Attachment[]) => void;
  onStopStreaming: () => void;
  onOpenPricing: () => void;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Impossible de lire le fichier.'));
    reader.readAsDataURL(file);
  });
}

export function Composer({
  isStreaming,
  maxAttachments,
  useWebSearch,
  quotaExceeded,
  onToggleWebSearch,
  onSend,
  onStopStreaming,
  onOpenPricing,
}: ComposerProps) {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [parsingFiles, setParsingFiles] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0) return;

    setFileError(null);
    setParsingFiles(true);

    try {
      const added: Attachment[] = [];
      let count = attachments.length;

      for (const file of fileList) {
        const check = validateAttachmentFile(file, count, maxAttachments);
        if (!check.valid) {
          setFileError(check.error);
          break;
        }

        if (check.kind === 'image') {
          const base64Data = await fileToBase64(file);
          const mimeType = file.type || 'image/png';
          added.push({
            id: generateSafeId('att'),
            name: file.name,
            mimeType,
            size: file.size,
            kind: 'image',
            base64Data,
            previewUrl: `data:${mimeType};base64,${base64Data}`,
          });
        } else if (check.kind === 'pdf') {
          const base64Data = await fileToBase64(file);
          added.push({
            id: generateSafeId('att'),
            name: file.name,
            mimeType: 'application/pdf',
            size: file.size,
            kind: 'pdf',
            base64Data,
          });
        } else if (check.kind === 'document') {
          const base64Data = await fileToBase64(file);
          const parsed = await parseWordDocument(file.name, base64Data);
          added.push({
            id: generateSafeId('att'),
            name: file.name,
            mimeType: file.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            size: file.size,
            kind: 'document',
            extractedText: parsed.text,
          });
        } else {
          const extractedText = (await file.text()).slice(0, 80_000);
          added.push({
            id: generateSafeId('att'),
            name: file.name,
            mimeType: file.type || 'text/plain',
            size: file.size,
            kind: 'text',
            extractedText,
          });
        }
        count += 1;
      }

      if (added.length > 0) {
        setAttachments((prev) => [...prev, ...added]);
      }
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : 'Erreur lors du traitement du fichier.'
      );
    } finally {
      setParsingFiles(false);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
    setFileError(null);
  };

  const toggleMicrophone = () => {
    setMicError(null);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SpeechCtor =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (typeof SpeechCtor !== 'function') {
      setMicError(
        'La dictée vocale n’est pas disponible dans ce navigateur. Utilisez Chrome, Edge ou Safari.'
      );
      return;
    }

    try {
      const recognition = new (SpeechCtor as new () => SpeechRecognitionInstance)();
      recognition.lang = 'fr-FR';
      recognition.continuous = true;
      recognition.interimResults = true;
      const baseText = text.trim() ? `${text.trim()} ` : '';

      recognition.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setText(baseText + transcript);
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error === 'not-allowed') {
          setMicError('Autorisez l’accès au microphone dans les réglages de votre navigateur.');
        } else {
          setMicError('Dictée interrompue. Vérifiez votre microphone.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch {
      setMicError('Impossible de démarrer le microphone.');
      setIsListening(false);
    }
  };

  const handleSubmit = () => {
    if (isStreaming || parsingFiles) return;
    if (quotaExceeded) {
      onOpenPricing();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed && attachments.length === 0) return;
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }
    onSend(trimmed, attachments);
    setText('');
    setAttachments([]);
    setFileError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const canSend = (text.trim().length > 0 || attachments.length > 0) && !parsingFiles;

  return (
    <div className="shrink-0 px-4 lg:px-8 pb-4 pt-2 bg-white dark:bg-slate-950">
      <div className="max-w-3xl mx-auto">
        {quotaExceeded && (
          <div className="mb-2.5 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-200">
            <span>Vous avez atteint le quota mensuel de votre formule actuelle.</span>
            <button
              type="button"
              onClick={onOpenPricing}
              className="font-semibold underline whitespace-nowrap shrink-0"
            >
              Changer de formule
            </button>
          </div>
        )}

        {(fileError || micError) && (
          <div className="mb-2 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
            <span>{fileError || micError}</span>
            <button
              type="button"
              onClick={() => {
                setFileError(null);
                setMicError(null);
              }}
              aria-label="Fermer le message d'erreur"
              className="p-0.5 hover:opacity-75"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus-within:border-blue-600 dark:focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-600/15 transition-all">
          {/* Attachment chips inside composer */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 px-3.5 pt-3">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
                >
                  {att.kind === 'image' && att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="w-6 h-6 rounded object-cover shrink-0"
                    />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  )}
                  <span className="max-w-[160px] truncate">{att.name}</span>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {formatFileSize(att.size)}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeAttachment(att.id)}
                    aria-label={`Retirer le fichier ${att.name}`}
                    className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Textarea */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              isListening
                ? 'Écoute en cours… parlez maintenant.'
                : 'Écrivez votre message à Verbe…'
            }
            aria-label="Message à envoyer à l'assistant"
            className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none max-h-[180px]"
          />

          {/* Bottom action bar */}
          <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5">
            <div className="flex items-center gap-1">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPTED_EXTENSIONS.join(',')}
                onChange={handleFileChange}
                className="hidden"
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={parsingFiles}
                aria-label="Joindre un fichier PDF, Word ou image"
                className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
              >
                {parsingFiles ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Paperclip className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={onToggleWebSearch}
                aria-pressed={useWebSearch}
                aria-label="Rechercher sur le web"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  useWebSearch
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Recherche web</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMicrophone}
                aria-label={isListening ? 'Arrêter la dictée vocale' : 'Activer le microphone'}
                className={`p-2 rounded-lg transition-colors ${
                  isListening
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopStreaming}
                  aria-label="Arrêter la génération"
                  className="w-9 h-9 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center hover:opacity-90 transition-opacity"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!canSend}
                  aria-label="Envoyer le message"
                  className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                    canSend
                      ? 'bg-blue-600 hover:bg-blue-700 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="text-[11px] text-center text-slate-400 dark:text-slate-500 mt-2">
          Verbe peut commettre des erreurs. Vérifiez les informations importantes et vos documents critiques.
        </p>
      </div>
    </div>
  );
}
