import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import { verifyStripeWebhookSignature } from './stripeWebhook';

const SECRET = 'whsec_test_secret_12345';

function makeHeader(rawBody: Buffer, ts: number, secret = SECRET): string {
  const sig = crypto
    .createHmac('sha256', secret)
    .update(Buffer.concat([Buffer.from(`${ts}.`, 'utf8'), rawBody]))
    .digest('hex');
  return `t=${ts},v1=${sig}`;
}

test('verifyStripeWebhookSignature accepts a valid recent signature', () => {
  const now = 1_760_000_000;
  const body = Buffer.from(JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' }));
  const header = makeHeader(body, now - 10);
  const res = verifyStripeWebhookSignature(body, header, SECRET, { nowUnixSeconds: now });
  assert.equal(res.valid, true);
});

test('verifyStripeWebhookSignature rejects tampered payload', () => {
  const now = 1_760_000_000;
  const original = Buffer.from('{"id":"evt_1","amount":1900}');
  const tampered = Buffer.from('{"id":"evt_1","amount":0}');
  const header = makeHeader(original, now);
  const res = verifyStripeWebhookSignature(tampered, header, SECRET, { nowUnixSeconds: now });
  assert.equal(res.valid, false);
});

test('verifyStripeWebhookSignature rejects expired timestamp', () => {
  const now = 1_760_000_000;
  const body = Buffer.from('{"id":"evt_1"}');
  const header = makeHeader(body, now - 600);
  const res = verifyStripeWebhookSignature(body, header, SECRET, { nowUnixSeconds: now });
  assert.equal(res.valid, false);
});

test('verifyStripeWebhookSignature rejects missing or malformed header', () => {
  const body = Buffer.from('{"id":"evt_1"}');
  assert.equal(verifyStripeWebhookSignature(body, undefined, SECRET).valid, false);
  assert.equal(verifyStripeWebhookSignature(body, 't=abc,v1=xyz', SECRET).valid, false);
});
