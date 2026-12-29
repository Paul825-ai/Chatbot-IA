import type { BillingCycle, ModelDefinition, ModelId, PlanId } from '../types';

export interface PlanDefinition {
  id: PlanId;
  name: string;
  audience: string;
  monthlyPriceEur: number;
  annualPriceEur: number; // per month when billed annually
  monthlyMessageLimit: number;
  maxAttachmentsPerMessage: number;
  webSearchIncluded: boolean;
  voiceModeIncluded: boolean;
  documentAnalysisIncluded: boolean;
  allowedModels: ModelId[];
  highlights: string[];
  recommended?: boolean;
}

export const PLANS: PlanDefinition[] = [
  {
    id: 'gratuit',
    name: 'Gratuit',
    audience: 'Pour découvrir Verbe au quotidien',
    monthlyPriceEur: 0,
    annualPriceEur: 0,
    monthlyMessageLimit: 40,
    maxAttachmentsPerMessage: 2,
    webSearchIncluded: true,
    voiceModeIncluded: true,
    documentAnalysisIncluded: true,
    allowedModels: ['gemini-3.5-flash-lite', 'gemini-helium'],
    highlights: [
      '40 messages par mois',
      'Modèles Rapide et Standard',
      'Analyse de 2 fichiers par message',
      'Recherche web et dictée vocale',
      'Historique sauvegardé',
    ],
  },
  {
    id: 'premium',
    name: 'Premium',
    audience: 'Pour les indépendants et créatifs',
    monthlyPriceEur: 19,
    annualPriceEur: 15,
    monthlyMessageLimit: 500,
    maxAttachmentsPerMessage: 5,
    webSearchIncluded: true,
    voiceModeIncluded: true,
    documentAnalysisIncluded: true,
    allowedModels: ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-helium-thinking'],
    highlights: [
      '500 messages par mois',
      'Accès au mode Raisonnement avancé',
      'Analyse PDF, Word et images (5 fichiers)',
      'Recherche web avec sources citées',
      'Export complet des conversations',
    ],
    recommended: true,
  },
  {
    id: 'professionnel',
    name: 'Professionnel',
    audience: 'Pour les équipes et usages intensifs',
    monthlyPriceEur: 49,
    annualPriceEur: 39,
    monthlyMessageLimit: 3000,
    maxAttachmentsPerMessage: 5,
    webSearchIncluded: true,
    voiceModeIncluded: true,
    documentAnalysisIncluded: true,
    allowedModels: ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-helium-thinking'],
    highlights: [
      '3 000 messages par mois',
      'Priorité sur tous les modèles IA',
      'Instructions système étendues',
      'Conversations vocales en continu',
      'Support prioritaire et facturation pro',
    ],
  },
];

export const MODELS: ModelDefinition[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Verbe Rapide',
    shortLabel: 'Rapide',
    description: 'Réponses instantanées pour la rédaction, les résumés et la traduction.',
    minPlan: 'gratuit',
    apiModel: 'gemini-3.5-flash-lite',
    thinkingLevel: 'minimal',
    speedLabel: 'Ultra-rapide',
  },
  {
    id: 'gemini-helium',
    label: 'Verbe Standard',
    shortLabel: 'Standard',
    description: 'Équilibre optimal entre qualité, vitesse, code et analyse multimodale.',
    minPlan: 'gratuit',
    apiModel: 'gemini-helium',
    thinkingLevel: 'medium',
    speedLabel: 'Équilibré',
  },
  {
    id: 'gemini-helium-thinking',
    label: 'Verbe Raisonnement',
    shortLabel: 'Raisonnement',
    description: 'Analyse approfondie pour l’architecture logicielle, les maths et la synthèse.',
    minPlan: 'premium',
    apiModel: 'gemini-helium',
    thinkingLevel: 'high',
    speedLabel: 'Approfondi',
  },
];

export const LANGUAGES = [
  'Français',
  'English',
  'Español',
  'Deutsch',
  'Italiano',
  'Português',
  'العربية',
  '日本語',
  '中文',
] as const;

export function getPlanById(planId: PlanId): PlanDefinition {
  return PLANS.find((p) => p.id === planId) ?? PLANS[0];
}

export function getModelById(modelId: ModelId): ModelDefinition {
  return MODELS.find((m) => m.id === modelId) ?? MODELS[1];
}

export function canPlanUseModel(planId: PlanId, modelId: ModelId): boolean {
  const plan = getPlanById(planId);
  return plan.allowedModels.includes(modelId);
}

export function getCurrentMonthKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getEffectiveUsageCount(
  count: number,
  resetKey: string,
  now: Date = new Date()
): number {
  return resetKey === getCurrentMonthKey(now) ? Math.max(0, count) : 0;
}

export function getRemainingMessages(
  planId: PlanId,
  count: number,
  resetKey: string,
  now: Date = new Date()
): number {
  const plan = getPlanById(planId);
  const used = getEffectiveUsageCount(count, resetKey, now);
  return Math.max(0, plan.monthlyMessageLimit - used);
}

export function getUsagePercentage(
  planId: PlanId,
  count: number,
  resetKey: string,
  now: Date = new Date()
): number {
  const plan = getPlanById(planId);
  const used = getEffectiveUsageCount(count, resetKey, now);
  return Math.min(100, Math.round((used / plan.monthlyMessageLimit) * 100));
}

export function formatPlanPrice(plan: PlanDefinition, cycle: BillingCycle): string {
  const price = cycle === 'annual' ? plan.annualPriceEur : plan.monthlyPriceEur;
  if (price === 0) return '0 €';
  return `${price} €`;
}
