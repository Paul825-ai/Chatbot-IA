import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import mammoth from 'mammoth';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { HANDLED_STRIPE_EVENTS, verifyStripeWebhookSignature } from './server/stripeWebhook';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ALLOWED_MODELS: Record<
  string,
  { apiModel: string; thinkingLevel: 'minimal' | 'low' | 'medium' | 'high'; label: string }
> = {
  'gemini-3.5-flash-lite': {
    apiModel: 'gemini-3.5-flash-lite',
    thinkingLevel: 'minimal',
    label: 'Verbe Rapide',
  },
  'gemini-helium': {
    apiModel: 'gemini-helium',
    thinkingLevel: 'medium',
    label: 'Verbe Standard',
  },
  'gemini-helium-thinking': {
    apiModel: 'gemini-helium',
    thinkingLevel: 'high',
    label: 'Verbe Raisonnement',
  },
};

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

let cachedAiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_GEMINI_KEY');
  }
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAiClient;
}

// Simple bounded in-memory rate limiter per IP
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(req: Request, maxRequests = 40, windowMs = 60_000): boolean {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    if (rateBuckets.size > 2000) {
      rateBuckets.clear();
    }
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) return false;
  bucket.count += 1;
  return true;
}

const attachmentSchema = z.object({
  name: z.string().min(1).max(160),
  mimeType: z.string().min(1).max(120),
  kind: z.enum(['image', 'pdf', 'document', 'text']),
  base64Data: z.string().max(15_000_000).optional(),
  extractedText: z.string().max(120_000).optional(),
});

const historyMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(60_000),
});

const chatRequestSchema = z.object({
  modelId: z.enum(['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-helium-thinking']),
  message: z.string().max(40_000),
  history: z.array(historyMessageSchema).max(30).default([]),
  attachments: z.array(attachmentSchema).max(5).default([]),
  useWebSearch: z.boolean().default(false),
  language: z.string().min(1).max(32).default('Français'),
  systemPrompt: z.string().max(1500).optional(),
});

const titleRequestSchema = z.object({
  prompt: z.string().min(1).max(500),
  language: z.string().max(32).default('Français'),
});

const parseDocSchema = z.object({
  fileName: z.string().min(1).max(160),
  base64Data: z.string().min(1).max(15_000_000),
});

const checkoutSchema = z.object({
  planId: z.enum(['premium', 'professionnel']),
  billingCycle: z.enum(['monthly', 'annual']),
  customerEmail: z.string().email().max(254).optional(),
});

function buildSystemInstruction(language: string, userSystemPrompt?: string): string {
  const parts = [
    `Tu es Verbe, un assistant conversationnel intelligent, fiable, clair et professionnel.`,
    `Réponds principalement en ${language}, sauf si l'utilisateur demande explicitement une autre langue ou une traduction.`,
    `Structure tes réponses de façon lisible avec du Markdown sobre (titres courts, listes concises, blocs de code typés lorsque pertinent).`,
    `Rigueur factuelle : ne jamais inventer de faits, de citations, de liens ou de statistiques. Si une information est incertaine, récente ou hors de ta portée sans source vérifiée, dis-le clairement et explique tes limites.`,
    `Quand tu fournis du code, explique brièvement son fonctionnement et signale les éventuels cas limites.`,
  ];
  if (userSystemPrompt && userSystemPrompt.trim().length > 0) {
    parts.push(`Instructions personnalisées de l'utilisateur :\n${userSystemPrompt.trim()}`);
  }
  return parts.join('\n\n');
}

function formatGeminiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw === 'MISSING_GEMINI_KEY') {
    return {
      status: 503,
      message:
        "La clé API Gemini n'est pas configurée côté serveur. Vérifiez la variable GEMINI_API_KEY dans les paramètres Secrets.",
    };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('403') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message:
        "Accès refusé par le service IA. Vérifiez la validité de la clé GEMINI_API_KEY dans les paramètres Secrets.",
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED') || raw.toLowerCase().includes('quota')) {
    return {
      status: 429,
      message:
        'Le quota temporaire du modèle IA est atteint. Patientez quelques instants ou changez vers le modèle Rapide.',
    };
  }
  if (raw.includes('timeout') || raw.includes('ECONNRESET') || raw.includes('ENOTFOUND')) {
    return {
      status: 504,
      message:
        'La connexion avec le service IA a expiré. Vérifiez votre réseau et réessayez.',
    };
  }
  return {
    status: 500,
    message:
      'Une erreur est survenue lors de la génération de la réponse IA. Veuillez réessayer.',
  };
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function extractCitationsFromSteps(steps: unknown): Array<{ title: string; url: string }> {
  const seen = new Set<string>();
  const citations: Array<{ title: string; url: string }> = [];
  if (!Array.isArray(steps)) return citations;

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as { type?: string; content?: unknown };
    if (s.type !== 'model_output' || !Array.isArray(s.content)) continue;

    for (const block of s.content) {
      if (!block || typeof block !== 'object') continue;
      const b = block as { type?: string; annotations?: unknown };
      if (b.type !== 'text' || !Array.isArray(b.annotations)) continue;

      for (const ann of b.annotations) {
        if (!ann || typeof ann !== 'object') continue;
        const a = ann as { type?: string; url?: string; title?: string };
        if (a.type === 'url_citation' && typeof a.url === 'string' && isSafeHttpUrl(a.url)) {
          if (seen.has(a.url)) continue;
          seen.add(a.url);
          let fallbackTitle = a.url;
          try {
            fallbackTitle = new URL(a.url).hostname.replace(/^www\./, '');
          } catch {
            // keep raw URL
          }
          citations.push({
            url: a.url,
            title: (a.title && a.title.trim()) || fallbackTitle,
          });
          if (citations.length >= 12) return citations;
        }
      }
    }
  }
  return citations;
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Stripe webhook MUST receive the raw unparsed body for HMAC-SHA256 signature verification
  app.post(
    '/api/billing/webhook',
    express.raw({ type: 'application/json', limit: '2mb' }),
    (req: Request, res: Response) => {
      const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
      if (!webhookSecret) {
        res.status(503).json({
          error:
            "La variable STRIPE_WEBHOOK_SECRET n'est pas configurée dans les paramètres Secrets.",
        });
        return;
      }

      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: 'Corps de requête brut invalide.' });
        return;
      }

      const verification = verifyStripeWebhookSignature(
        req.body,
        req.header('stripe-signature'),
        webhookSecret
      );
      if (!verification.valid) {
        res.status(400).json({ error: verification.reason || 'Signature invalide.' });
        return;
      }

      let event: { id?: string; type?: string; data?: { object?: Record<string, unknown> } };
      try {
        event = JSON.parse(req.body.toString('utf8'));
      } catch {
        res.status(400).json({ error: 'Payload JSON Stripe invalide.' });
        return;
      }

      const eventType = typeof event.type === 'string' ? event.type : 'unknown';
      const handled = HANDLED_STRIPE_EVENTS.has(eventType);

      // Events are verified and acknowledged; connect server-side subscription DB/Admin IAM in production
      // to persist plan updates automatically outside preview mode.
      console.log(`Stripe webhook verified: ${eventType} (${event.id || 'no-id'}) handled=${handled}`);
      res.status(200).json({ received: true, eventType, handled });
    }
  );

  app.use(express.json({ limit: '20mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const geminiConfigured =
      Boolean(process.env.GEMINI_API_KEY) && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY';
    const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY);
    const webhookConfigured = Boolean(process.env.STRIPE_WEBHOOK_SECRET);
    res.json({ ok: true, geminiConfigured, stripeConfigured, webhookConfigured });
  });

  app.post('/api/parse-document', async (req: Request, res: Response) => {
    if (!checkRateLimit(req, 20, 60_000)) {
      res.status(429).json({ error: 'Trop de requêtes. Réessayez dans une minute.' });
      return;
    }

    const parsed = parseDocSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Fichier Word invalide ou trop volumineux.' });
      return;
    }

    const { fileName, base64Data } = parsed.data;
    if (!fileName.toLowerCase().endsWith('.docx')) {
      res.status(400).json({ error: 'Seuls les fichiers Word au format .docx sont pris en charge.' });
      return;
    }

    try {
      const buffer = Buffer.from(base64Data, 'base64');
      if (buffer.length > 10 * 1024 * 1024) {
        res.status(413).json({ error: 'Le fichier Word dépasse 10 Mo.' });
        return;
      }
      const result = await mammoth.extractRawText({ buffer });
      const text = result.value.trim().slice(0, 100_000);
      const wordCount = text ? text.split(/\s+/).length : 0;
      res.json({ text, wordCount });
    } catch (err) {
      console.error('DOCX parse error:', err);
      res.status(400).json({
        error: "Impossible de lire ce fichier .docx. Vérifiez qu'il n'est pas corrompu ou protégé par mot de passe.",
      });
    }
  });

  app.post('/api/title', async (req: Request, res: Response) => {
    if (!checkRateLimit(req, 30, 60_000)) {
      res.status(429).json({ error: 'Trop de requêtes.' });
      return;
    }
    const parsed = titleRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Requête invalide.' });
      return;
    }

    try {
      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: `Génère un titre très court (3 à 6 mots maximum, sans guillemets, sans point final) en ${parsed.data.language} résumant cette demande :\n\n${parsed.data.prompt}`,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      const rawTitle = (interaction.output_text ?? '')
        .replace(/^["«»'\s]+|["«»'.\s]+$/g, '')
        .replace(/\n.*/s, '')
        .trim()
        .slice(0, 90);
      res.json({ title: rawTitle || parsed.data.prompt.slice(0, 48).trim() });
    } catch {
      res.json({ title: parsed.data.prompt.replace(/\s+/g, ' ').trim().slice(0, 48) });
    }
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    if (!checkRateLimit(req, 40, 60_000)) {
      res.status(429).json({
        error: 'Limite temporaire de requêtes atteinte. Patientez quelques secondes.',
      });
      return;
    }

    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Requête invalide ou trop volumineuse.' });
      return;
    }

    const { modelId, message, history, attachments, useWebSearch, language, systemPrompt } =
      parsed.data;

    if (!message.trim() && attachments.length === 0) {
      res.status(400).json({ error: 'Saisissez un message ou joignez un fichier.' });
      return;
    }

    const modelConfig = ALLOWED_MODELS[modelId];
    if (!modelConfig) {
      res.status(400).json({ error: 'Modèle IA non reconnu.' });
      return;
    }

    // Build stateless multi-turn input steps
    const steps: Array<Record<string, unknown>> = [];
    for (const turn of history) {
      const trimmed = turn.content.trim();
      if (!trimmed) continue;
      if (turn.role === 'user') {
        steps.push({
          type: 'user_input',
          content: [{ type: 'text', text: trimmed }],
        });
      } else {
        steps.push({
          type: 'model_output',
          content: [{ type: 'text', text: trimmed }],
        });
      }
    }

    const currentContent: Array<Record<string, unknown>> = [];
    for (const att of attachments) {
      if (att.kind === 'image' && att.base64Data) {
        const mime = ALLOWED_IMAGE_MIMES.has(att.mimeType) ? att.mimeType : 'image/png';
        currentContent.push({
          type: 'image',
          mime_type: mime,
          data: att.base64Data,
        });
      } else if (att.kind === 'pdf' && att.base64Data) {
        currentContent.push({
          type: 'document',
          mime_type: 'application/pdf',
          data: att.base64Data,
        });
      } else if ((att.kind === 'document' || att.kind === 'text') && att.extractedText) {
        currentContent.push({
          type: 'text',
          text: `Contenu extrait du fichier « ${att.name} » :\n\n${att.extractedText.slice(0, 80_000)}`,
        });
      }
    }

    const promptText =
      message.trim() ||
      'Analyse les pièces jointes ci-dessus et présente un résumé clair et structuré.';
    currentContent.push({ type: 'text', text: promptText });

    steps.push({
      type: 'user_input',
      content: currentContent,
    });

    const hasUrlInPrompt = /https?:\/\/[^\s]+/i.test(promptText);
    const tools: Array<{ type: 'google_search' | 'url_context' }> = [];
    if (useWebSearch) {
      tools.push({ type: 'google_search' });
    }
    if (hasUrlInPrompt) {
      tools.push({ type: 'url_context' });
    }

    let ai: GoogleGenAI;
    try {
      ai = getAiClient();
    } catch (err) {
      const formatted = formatGeminiErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    // SSE headers
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    // Send immediate SSE comment so proxies and browsers keep stream open
    res.write(': connected\n\n');

    let clientAborted = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientAborted = true;
      }
    });

    const heartbeat = setInterval(() => {
      if (!res.writableEnded && !clientAborted) {
        res.write(': ping\n\n');
      }
    }, 8000);

    try {
      const createParams: Record<string, unknown> = {
        model: modelConfig.apiModel,
        input: steps,
        system_instruction: buildSystemInstruction(language, systemPrompt),
        generation_config: { thinking_level: modelConfig.thinkingLevel },
        stream: true,
        store: false,
      };
      if (tools.length > 0) {
        createParams.tools = tools;
      }

      const stream = (await ai.interactions.create(
        createParams as unknown as Parameters<typeof ai.interactions.create>[0]
      )) as unknown as AsyncIterable<{
        event_type?: string;
        delta?: { type?: string; text?: string };
        interaction?: { steps?: unknown };
      }>;

      let emittedText = false;
      for await (const event of stream) {
        if (clientAborted) break;

        if (
          event.event_type === 'step.delta' &&
          event.delta?.type === 'text' &&
          typeof event.delta.text === 'string' &&
          event.delta.text.length > 0
        ) {
          emittedText = true;
          writeEvent({ type: 'delta', text: event.delta.text });
        } else if (event.event_type === 'interaction.completed' && event.interaction?.steps) {
          const citations = extractCitationsFromSteps(event.interaction.steps);
          if (citations.length > 0) {
            writeEvent({ type: 'citations', citations });
          }
        }
      }

      if (!clientAborted && !emittedText) {
        writeEvent({
          type: 'delta',
          text: "Je n'ai pas pu produire de réponse exploitable pour cette demande. Pouvez-vous la reformuler ?",
        });
      }

      if (!clientAborted) {
        writeEvent({ type: 'done' });
      }
    } catch (err) {
      console.error('Gemini streaming error:', err);
      const formatted = formatGeminiErrorMessage(err);
      writeEvent({ type: 'error', error: formatted.message });
    } finally {
      clearInterval(heartbeat);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/billing/checkout', async (req: Request, res: Response) => {
    if (!checkRateLimit(req, 10, 60_000)) {
      res.status(429).json({ error: 'Trop de requêtes. Patientez un instant.' });
      return;
    }
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paramètres de facturation invalides.' });
      return;
    }

    const stripeKey = process.env.STRIPE_SECRET_KEY;
    const priceEnvMap: Record<string, string | undefined> = {
      'premium:monthly': process.env.STRIPE_PRICE_PREMIUM_MONTHLY,
      'premium:annual': process.env.STRIPE_PRICE_PREMIUM_ANNUAL,
      'professionnel:monthly': process.env.STRIPE_PRICE_PRO_MONTHLY,
      'professionnel:annual': process.env.STRIPE_PRICE_PRO_ANNUAL,
    };
    const priceId = priceEnvMap[`${parsed.data.planId}:${parsed.data.billingCycle}`];

    if (!stripeKey || !priceId) {
      res.json({
        configured: false,
        message:
          "Le paiement Stripe en direct n'est pas encore configuré sur ce serveur (variables STRIPE_SECRET_KEY / STRIPE_PRICE_*). Vous pouvez activer cette formule en mode aperçu dès maintenant.",
      });
      return;
    }

    const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const form = new URLSearchParams({
      mode: 'subscription',
      success_url: `${appUrl}/?checkout=success&plan=${parsed.data.planId}`,
      cancel_url: `${appUrl}/?checkout=cancel`,
      'line_items[0][price]': priceId,
      'line_items[0][quantity]': '1',
    });
    if (parsed.data.customerEmail) {
      form.append('customer_email', parsed.data.customerEmail);
    }

    try {
      const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });
      const data = (await response.json()) as { url?: string; error?: { message?: string } };
      if (!response.ok || !data.url) {
        res.status(502).json({
          error: data.error?.message || 'Impossible de créer la session de paiement Stripe.',
        });
        return;
      }
      res.json({ configured: true, url: data.url });
    } catch (err) {
      console.error('Stripe checkout error:', err);
      res.status(502).json({ error: 'Erreur de communication avec Stripe.' });
    }
  });

  // Global error handler for unexpected JSON parse errors etc.
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Erreur interne du serveur.' });
    }
  });

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Verbe server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
