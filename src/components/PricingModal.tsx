import { useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import type { BillingCycle, PlanId, UserProfile } from '../types';
import { formatPlanPrice, PLANS } from '../utils/plans';
import { startBillingCheckout } from '../services/api';

interface PricingModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile;
  onChangePlanPreview: (planId: PlanId, billingCycle: BillingCycle) => void;
}

export function PricingModal({
  isOpen,
  onClose,
  profile,
  onChangePlanPreview,
}: PricingModalProps) {
  const [cycle, setCycle] = useState<BillingCycle>(profile.billingCycle);
  const [loadingPlan, setLoadingPlan] = useState<PlanId | null>(null);
  const [notice, setNotice] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  if (!isOpen) return null;

  const handleSelectPlan = async (planId: PlanId) => {
    setNotice(null);

    if (planId === 'gratuit') {
      onChangePlanPreview('gratuit', cycle);
      setNotice({
        type: 'info',
        text: 'Votre compte est repassé sur la formule Gratuit.',
      });
      return;
    }

    setLoadingPlan(planId);
    try {
      const result = await startBillingCheckout({
        planId,
        billingCycle: cycle,
        customerEmail: profile.email,
      });
      if (result.configured && result.url) {
        window.location.href = result.url;
        return;
      }
      // Stripe not yet configured on server: activate preview tier transparently
      onChangePlanPreview(planId, cycle);
      setNotice({
        type: 'info',
        text: `${result.message ?? 'Mode aperçu activé.'} Formule ${
          planId === 'premium' ? 'Premium' : 'Professionnel'
        } appliquée à votre espace.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors de l’initialisation du paiement.',
      });
    } finally {
      setLoadingPlan(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pricing-modal-title"
    >
      <div className="w-full max-w-5xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-950 z-10">
          <div>
            <h2
              id="pricing-modal-title"
              className="text-xl font-display font-semibold text-slate-900 dark:text-slate-50"
            >
              Abonnements et formules
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Choisissez la capacité adaptée à votre activité. Changement ou résiliation à tout moment.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les abonnements"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Billing cycle segmented control */}
          <div className="flex justify-center">
            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setCycle('monthly')}
                className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  cycle === 'monthly'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Facturation mensuelle
              </button>
              <button
                type="button"
                onClick={() => setCycle('annual')}
                className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  cycle === 'annual'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Annuelle (−20 %)
              </button>
            </div>
          </div>

          {notice && (
            <div
              className={`px-4 py-3 rounded-xl text-sm border ${
                notice.type === 'error'
                  ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                  : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-900/60 text-blue-800 dark:text-blue-200'
              }`}
            >
              {notice.text}
            </div>
          )}

          {/* 3-column pricing grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            {PLANS.map((plan) => {
              const isCurrent = profile.plan === plan.id && profile.billingCycle === cycle;
              const isLoading = loadingPlan === plan.id;

              return (
                <div
                  key={plan.id}
                  className={`flex flex-col p-6 rounded-xl border transition-colors ${
                    plan.recommended
                      ? 'border-blue-600 dark:border-blue-500 bg-slate-50/60 dark:bg-slate-900/80'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40'
                  }`}
                >
                  <div className="mb-5">
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-50">
                        {plan.name}
                      </h3>
                      {plan.recommended && (
                        <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                          Recommandé
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{plan.audience}</p>
                  </div>

                  <div className="mb-6">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-display font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                        {formatPlanPrice(plan, cycle)}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        / mois{cycle === 'annual' && plan.annualPriceEur > 0 ? ' (facturé à l’année)' : ''}
                      </span>
                    </div>
                  </div>

                  <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300 flex-1 mb-6">
                    {plan.highlights.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                        <span className="leading-snug">{feat}</span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    disabled={isCurrent || isLoading}
                    onClick={() => handleSelectPlan(plan.id)}
                    className={`w-full py-2.5 px-4 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                      isCurrent
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-default'
                        : plan.recommended
                        ? 'bg-blue-600 hover:bg-blue-700 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900'
                    }`}
                  >
                    {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>
                      {isCurrent
                        ? 'Formule actuelle'
                        : plan.id === 'gratuit'
                        ? 'Passer au Gratuit'
                        : `Choisir ${plan.name}`}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>

          {/* Comparison matrix */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-sm border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-slate-600 dark:text-slate-400">
                    Capacité mensuelle
                  </th>
                  <th className="text-right px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                    Gratuit
                  </th>
                  <th className="text-right px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                    Premium
                  </th>
                  <th className="text-right px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                    Professionnel
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                <tr>
                  <td className="px-4 py-3">Messages IA inclus</td>
                  <td className="px-4 py-3 text-right tabular-nums">40 / mois</td>
                  <td className="px-4 py-3 text-right tabular-nums">500 / mois</td>
                  <td className="px-4 py-3 text-right tabular-nums">3 000 / mois</td>
                </tr>
                <tr>
                  <td className="px-4 py-3">Fichiers joints par message</td>
                  <td className="px-4 py-3 text-right tabular-nums">2</td>
                  <td className="px-4 py-3 text-right tabular-nums">5</td>
                  <td className="px-4 py-3 text-right tabular-nums">5</td>
                </tr>
                <tr>
                  <td className="px-4 py-3">Mode Raisonnement avancé</td>
                  <td className="px-4 py-3 text-right text-slate-400">—</td>
                  <td className="px-4 py-3 text-right">Inclus</td>
                  <td className="px-4 py-3 text-right">Inclus</td>
                </tr>
                <tr>
                  <td className="px-4 py-3">Recherche web et citations</td>
                  <td className="px-4 py-3 text-right">Incluse</td>
                  <td className="px-4 py-3 text-right">Incluse</td>
                  <td className="px-4 py-3 text-right">Incluse</td>
                </tr>
                <tr>
                  <td className="px-4 py-3">Analyse PDF, Word et images</td>
                  <td className="px-4 py-3 text-right">Incluse</td>
                  <td className="px-4 py-3 text-right">Incluse</td>
                  <td className="px-4 py-3 text-right">Incluse</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
