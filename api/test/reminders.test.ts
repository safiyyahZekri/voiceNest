// Reminders (Web Push) with a fake scheduler and pusher: no QStash or VAPID keys needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import webpush, { type PushSubscription, type RequestOptions } from 'web-push';
import { handlePush } from '../api/v1/push';
import { AppError } from '../lib/errors';
import { HOP_MS, deliver, scheduleReminder } from '../lib/reminders';
import { WebPusher } from '../lib/reminders/web-push';
import type { Delivery, Pusher, PushPayload, Scheduler } from '../lib/reminders/ports';
import { REMINDER_ID_RE, parseCancelReminder, parseScheduleReminder } from '../lib/validate';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const SUB = { endpoint: 'https://web.push.apple.com/QGx1-abc', keys: { p256dh: 'BPk1aGVsbG8', auth: 'c2VjcmV0' } };
const REQ = { subscription: SUB, at: '2026-12-17T17:00:00Z', title: 'Call mama', body: 'before Maghrib', noteId: 'n1' };

function fakeScheduler(valid = true) {
  const scheduled: { delivery: Delivery; notBefore: Date }[] = [];
  const cancelled: string[] = [];
  const s: Scheduler = {
    async schedule(delivery, notBefore) { scheduled.push({ delivery, notBefore }); },
    async cancel(id) { cancelled.push(id); },
    async verify(_raw, signature) { if (!valid || !signature) throw new AppError(401, 'unauthorized', 'Bad Upstash-Signature.'); },
  };
  return { s, scheduled, cancelled };
}
function fakePusher(result: 'sent' | 'gone' = 'sent') {
  const sent: PushPayload[] = [];
  const p: Pusher = { async send(_sub, payload) { sent.push(payload); return result; } };
  return { p, sent };
}

test('parseScheduleReminder accepts a real push subscription and trims the text', () => {
  const r = parseScheduleReminder({ ...REQ, title: '  Call mama  ' }, NOW);
  assert.equal(r.title, 'Call mama');
  assert.equal(r.at, '2026-12-17T17:00:00.000Z');
});

test('parseScheduleReminder refuses non-push URLs, past times and missing keys', () => {
  const bad: Record<string, unknown>[] = [
    { ...REQ, subscription: { ...SUB, endpoint: 'https://evil.example.com/x' } },
    { ...REQ, subscription: { ...SUB, endpoint: 'https://push.apple.com.evil.com/x' } },
    { ...REQ, subscription: { ...SUB, endpoint: 'http://web.push.apple.com/x' } },
    { ...REQ, subscription: { endpoint: SUB.endpoint } },
    { ...REQ, at: '2026-12-17T11:00:00Z' },
    { ...REQ, at: 'tomorrow' },
    { ...REQ, at: '2028-12-17T11:00:00Z' },
    { ...REQ, title: ' ' },
  ];
  for (const b of bad) assert.throws(() => parseScheduleReminder(b, NOW), (e: unknown) => e instanceof AppError && e.status === 400);
});

test('parseCancelReminder only takes our reminder ids', () => {
  assert.throws(() => parseCancelReminder({ id: 'anything' }), AppError);
  assert.equal(parseCancelReminder({ id: 'rem_' + 'a'.repeat(32) }).id, 'rem_' + 'a'.repeat(32));
});

test('a reminder within 6 days is held until its time, labelled with its id', async () => {
  const { s, scheduled } = fakeScheduler();
  const { id } = await scheduleReminder(parseScheduleReminder(REQ, NOW), s, NOW);
  assert.match(id, REMINDER_ID_RE);
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].delivery.id, id);
  assert.equal(scheduled[0].notBefore.toISOString(), '2026-12-17T17:00:00.000Z');
});

test('a reminder 20 days away hops: held 6 days, then re-held with the same id until it is due', async () => {
  const { s, scheduled } = fakeScheduler();
  const { p, sent } = fakePusher();
  const at = NOW + 20 * 86_400_000;
  await scheduleReminder({ ...REQ, at: new Date(at).toISOString() }, s, NOW);
  assert.equal(scheduled[0].notBefore.getTime(), NOW + HOP_MS);
  let t = NOW + HOP_MS;
  const results = [];
  while (sent.length === 0) {
    results.push(await deliver(scheduled[scheduled.length - 1].delivery, s, p, t));
    t = scheduled[scheduled.length - 1].notBefore.getTime();
  }
  assert.deepEqual(results, ['hopped', 'hopped', 'hopped', 'sent']);
  assert.ok(scheduled.every((x) => x.delivery.id === scheduled[0].delivery.id));
  assert.deepEqual(sent[0], { title: 'Call mama', body: 'before Maghrib', noteId: 'n1' });
});

test('a delivery at its time is sent; an unsubscribed browser is "gone", not an error', async () => {
  const d: Delivery = { id: 'rem_' + 'b'.repeat(32), ...REQ };
  const due = Date.parse(REQ.at);
  assert.equal(await deliver(d, fakeScheduler().s, fakePusher().p, due), 'sent');
  assert.equal(await deliver(d, fakeScheduler().s, fakePusher('gone').p, due + 5000), 'gone');
});

test('/push refuses calls without a valid QStash signature and sends with one', async () => {
  const body = JSON.stringify({ id: 'rem_' + 'c'.repeat(32), ...REQ, at: new Date(Date.now() - 1000).toISOString() });
  const { p, sent } = fakePusher();
  const unsigned = await handlePush(new Request('https://x/api/v1/push', { method: 'POST', body }), fakeScheduler().s, p);
  assert.equal(unsigned.status, 401);
  assert.equal((await unsigned.json()).error.code, 'unauthorized');
  const forged = await handlePush(new Request('https://x/api/v1/push', { method: 'POST', body, headers: { 'Upstash-Signature': 'x' } }), fakeScheduler(false).s, p);
  assert.equal(forged.status, 401);
  assert.equal(sent.length, 0);
  const ok = await handlePush(new Request('https://x/api/v1/push', { method: 'POST', body, headers: { 'Upstash-Signature': 'ok' } }), fakeScheduler().s, p);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { result: 'sent' });
  assert.equal(sent.length, 1);
});

test('WebPusher builds a VAPID-signed, encrypted push request; 410 from the push service → gone', async () => {
  const { createECDH, randomBytes } = await import('node:crypto');
  const vapid = webpush.generateVAPIDKeys();
  const saved = { pub: process.env.VAPID_PUBLIC_KEY, priv: process.env.VAPID_PRIVATE_KEY, send: webpush.sendNotification };
  process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
  process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
  const browser = createECDH('prime256v1');
  browser.generateKeys();
  const sub = {
    endpoint: 'https://web.push.apple.com/QGx1-abc',
    keys: { p256dh: browser.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') },
  };
  // Stand-in for the network: build the exact request web-push would send (validates keys, encrypts, signs).
  let built: ReturnType<typeof webpush.generateRequestDetails> | undefined;
  let reply = 201;
  webpush.sendNotification = (async (s: PushSubscription, payload?: string | Buffer | null, opts?: RequestOptions) => {
    built = webpush.generateRequestDetails(s, payload ?? undefined, opts);
    if (reply !== 201) throw new webpush.WebPushError('gone', reply, {}, '', s.endpoint);
    return { statusCode: 201, body: '', headers: {} };
  }) as typeof webpush.sendNotification;
  try {
    assert.equal(await new WebPusher().send(sub, { title: 'Call mama', body: '', noteId: 'n1' }), 'sent');
    const h = built!.headers as Record<string, string>;
    assert.match(h.Authorization, /^vapid t=.+, k=/);
    assert.equal(h['Content-Encoding'], 'aes128gcm');
    assert.equal(Number(h.TTL), 6 * 3600);
    assert.equal(h.Urgency, 'high');
    assert.ok(Buffer.isBuffer(built!.body) && built!.body.length > 0);
    reply = 410;
    assert.equal(await new WebPusher().send(sub, { title: 'x', body: '', noteId: 'n1' }), 'gone');
  } finally {
    webpush.sendNotification = saved.send;
    process.env.VAPID_PUBLIC_KEY = saved.pub;
    process.env.VAPID_PRIVATE_KEY = saved.priv;
    if (saved.pub === undefined) delete process.env.VAPID_PUBLIC_KEY;
    if (saved.priv === undefined) delete process.env.VAPID_PRIVATE_KEY;
  }
});
