import crypto from 'crypto';

export interface VerifyStripeResult {
  valid: boolean;
  reason?: string;
}

/**
 * Verifies a Stripe Webhook `Stripe-Signature` header against the raw request body
 * using HMAC-SHA256 and constant-time comparison.
 */
export function verifyStripeWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  webhookSecret: string,
  options?: { toleranceSeconds?: number; nowUnixSeconds?: number }
): VerifyStripeResult {
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { valid: false, reason: 'En-tête Stripe-Signature manquant.' };
  }
  if (!webhookSecret) {
    return { valid: false, reason: 'Secret webhook Stripe non configuré.' };
  }

  let timestamp: string | null = null;
  const v1Signatures: string[] = [];

  for (const part of signatureHeader.split(',')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const value = part.slice(eqIdx + 1).trim();
    if (key === 't') {
      timestamp = value;
    } else if (key === 'v1' && value.length > 0) {
      v1Signatures.push(value);
    }
  }

  if (!timestamp || !/^\d+$/.test(timestamp) || v1Signatures.length === 0) {
    return { valid: false, reason: 'Format Stripe-Signature invalide.' };
  }

  const tsNum = Number(timestamp);
  const nowSec = options?.nowUnixSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = options?.toleranceSeconds ?? 300;

  if (Math.abs(nowSec - tsNum) > tolerance) {
    return { valid: false, reason: 'Signature Stripe expirée.' };
  }

  const signedPayload = Buffer.concat([
    Buffer.from(`${timestamp}.`, 'utf8'),
    rawBody,
  ]);
  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(signedPayload)
    .digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  for (const candidateHex of v1Signatures) {
    if (!/^[a-f0-9]+$/i.test(candidateHex)) continue;
    const candidateBuf = Buffer.from(candidateHex, 'hex');
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return { valid: true };
    }
  }

  return { valid: false, reason: 'Signature Stripe invalide.' };
}

export const HANDLED_STRIPE_EVENTS = new Set([
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.payment_failed',
]);
