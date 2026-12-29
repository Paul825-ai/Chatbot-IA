import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPlanUseModel,
  formatPlanPrice,
  getCurrentMonthKey,
  getRemainingMessages,
  getUsagePercentage,
} from './plans';

test('getRemainingMessages respects current month and resets next month', () => {
  const dec = new Date('2026-12-27T12:00:00Z');
  const jan = new Date('2027-01-01T00:05:00Z');
  assert.equal(getCurrentMonthKey(dec), '2026-12');
  assert.equal(getRemainingMessages('gratuit', 15, '2026-12', dec), 25);
  assert.equal(getRemainingMessages('gratuit', 55, '2026-12', dec), 0);
  // Resets when month key changes
  assert.equal(getRemainingMessages('gratuit', 40, '2026-12', jan), 40);
});

test('canPlanUseModel gates advanced thinking model to premium/pro', () => {
  assert.equal(canPlanUseModel('gratuit', 'gemini-3.5-flash-lite'), true);
  assert.equal(canPlanUseModel('gratuit', 'gemini-helium'), true);
  assert.equal(canPlanUseModel('gratuit', 'gemini-helium-thinking'), false);
  assert.equal(canPlanUseModel('premium', 'gemini-helium-thinking'), true);
  assert.equal(canPlanUseModel('professionnel', 'gemini-helium-thinking'), true);
});

test('getUsagePercentage caps at 100 and formatPlanPrice formats euros', () => {
  const now = new Date('2026-12-27T12:00:00Z');
  assert.equal(getUsagePercentage('gratuit', 20, '2026-12', now), 50);
  assert.equal(getUsagePercentage('gratuit', 999, '2026-12', now), 100);
  assert.equal(
    formatPlanPrice(
      {
        id: 'premium',
        name: 'Premium',
        audience: '',
        monthlyPriceEur: 19,
        annualPriceEur: 15,
        monthlyMessageLimit: 500,
        maxAttachmentsPerMessage: 5,
        webSearchIncluded: true,
        voiceModeIncluded: true,
        documentAnalysisIncluded: true,
        allowedModels: ['gemini-helium'],
        highlights: [],
      },
      'annual'
    ),
    '15 €'
  );
});
