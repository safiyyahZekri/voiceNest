// Unit tests with fake providers (no keys or network needed). Run: npm test
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import ffmpegPath from 'ffmpeg-static';
import { m4aToMp3 } from '../lib/audio';
import { sanitize } from '../lib/categorization/categorizer';
import { buildMessages } from '../lib/categorization/prompt';
import { ProviderError } from '../lib/errors';
import { postHandler, withKeys, type Res } from '../lib/http';
import { tidyTranscript, transcribe, transcriberChain } from '../lib/transcription';
import type { TranscriptionService } from '../lib/transcription/service';
import { parseCategorize, parseTranscribe } from '../lib/validate';
import categorizeHandler from '../api/v1/categorize';
import transcribeHandler from '../api/v1/transcribe';

const NOW = '2026-11-27T21:30:00+02:00';
const CATS = ['University', 'Personal', 'Work', 'Ideas', 'Errands', 'Family'];

function fakeRes() {
  const out: { status: number; body: any; headers: Record<string, string> } = { status: 0, body: undefined, headers: {} };
  const res: Res = {
    status(c) { out.status = c; return res; },
    json(b) { out.body = b; },
    end() {},
    setHeader(n, v) { out.headers[n] = v; },
  };
  return { res, out };
}

function makeM4a(seconds = 1): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'vn-'));
  const f = join(dir, 'tone.m4a');
  execFileSync(ffmpegPath as string, ['-loglevel', 'error', '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, '-c:a', 'aac', f]);
  return readFileSync(f);
}

const fake = (name: 'cohere' | 'groq', fn: () => Promise<string>): TranscriptionService => ({ name, transcribe: fn });

// ---- audio ----

test('ffmpeg converts m4a to mp3', async () => {
  const mp3 = await m4aToMp3(makeM4a());
  // mp3 starts with an ID3 tag or an MPEG frame sync
  assert.ok(mp3.subarray(0, 3).toString() === 'ID3' || (mp3[0] === 0xff && (mp3[1] & 0xe0) === 0xe0));
});

test('ffmpeg rejects non-audio with bad_audio', async () => {
  await assert.rejects(m4aToMp3(Buffer.alloc(500, 7)), (e: any) => e.code === 'bad_audio' && e.status === 400);
});

// ---- transcribe ----

test('transcribe uses the primary provider', async () => {
  const r = await transcribe({ audioBase64: '', mimeType: 'audio/m4a', language: 'ar', audio: Buffer.alloc(1) },
    [fake('cohere', async () => 'أهلا'), fake('groq', async () => 'no')], async (b) => b);
  assert.deepEqual(r, { text: 'أهلا', provider: 'cohere' });
});

test('transcribe falls back to Groq on Cohere 429', async () => {
  const r = await transcribe({ audioBase64: '', mimeType: 'audio/m4a', language: 'ar', audio: Buffer.alloc(1) },
    [fake('cohere', async () => { throw new ProviderError('Cohere', 429, 'slow down'); }), fake('groq', async () => 'fallback')], async (b) => b);
  assert.deepEqual(r, { text: 'fallback', provider: 'groq' });
});

test('transcribe does not fall back on a 401 (bad key)', async () => {
  await assert.rejects(
    transcribe({ audioBase64: '', mimeType: 'audio/m4a', language: 'en', audio: Buffer.alloc(1) },
      [fake('cohere', async () => { throw new ProviderError('Cohere', 401, 'bad key'); }), fake('groq', async () => 'x')], async (b) => b),
    (e: any) => e.status === 401,
  );
});

test('TRANSCRIBER env picks the order', () => {
  assert.deepEqual(transcriberChain('cohere').map((p) => p.name), ['cohere', 'groq']);
  assert.deepEqual(transcriberChain('groq').map((p) => p.name), ['groq', 'cohere']);
  assert.deepEqual(transcriberChain(undefined).map((p) => p.name), ['cohere', 'groq']);
});

// ---- validation ----

test('parseTranscribe validates fields', () => {
  const ok = parseTranscribe({ audioBase64: Buffer.alloc(200, 1).toString('base64'), mimeType: 'audio/m4a', language: 'ar' });
  assert.equal(ok.audio.length, 200);
  assert.throws(() => parseTranscribe({ audioBase64: 'AAAA', mimeType: 'audio/wav', language: 'ar' }), /mimeType/);
  assert.throws(() => parseTranscribe({ audioBase64: 'AAAA', mimeType: 'audio/m4a', language: 'fr' }), /language/);
  assert.throws(() => parseTranscribe({ audioBase64: '%%%%', mimeType: 'audio/m4a', language: 'ar' }), /base64/);
});

test('parseCategorize drops Unsorted and validates now', () => {
  const r = parseCategorize({ text: ' hi ', categories: ['Work', 'Unsorted', 'Work'], corrections: [], now: NOW });
  assert.deepEqual(r.categories, ['Work']);
  assert.equal(r.text, 'hi');
  assert.throws(() => parseCategorize({ text: 'x', categories: [], corrections: [], now: 'tomorrow' }), /now/);
  assert.throws(() => parseCategorize({ text: 'x', categories: [], corrections: new Array(6).fill({ text: 'a', category: 'b' }), now: NOW }), /5/);
});

// ---- categorize output safety ----

test('sanitize keeps a valid category and fixes its case', () => {
  const req = { text: 'x', categories: CATS, corrections: [], now: NOW };
  assert.equal(sanitize({ category: 'university' }, req).category, 'University');
  assert.equal(sanitize({ category: 'Shopping' }, req).category, 'Unsorted');
  assert.equal(sanitize({}, req).category, 'Unsorted');
});

test('sanitize drops past or invalid reminders and fills title/cleanedText', () => {
  const req = { text: 'لازم اذاكر للامتحان بكرة الصبح', categories: CATS, corrections: [], now: NOW };
  assert.equal(sanitize({ reminderAt: '2026-11-28T09:00:00+02:00' }, req).reminderAt, '2026-11-28T09:00:00+02:00');
  assert.equal(sanitize({ reminderAt: '2026-11-20T09:00:00+02:00' }, req).reminderAt, null);
  assert.equal(sanitize({ reminderAt: 'بكرة' }, req).reminderAt, null);
  const s = sanitize({ title: 'x'.repeat(100), keywords: ['a', 'a', 3, ' b '] }, req);
  assert.equal(s.cleanedText, req.text);
  assert.ok(s.title.length <= 60);
  assert.deepEqual(s.keywords, ['a', 'b']);
});

test('sanitize keeps the original text if the model translated or summarized it', () => {
  const text = 'عندي meeting مع التيم بكرة الساعة 10 ولازم اراجع ال lecture notes قبلها';
  const req = { text, categories: CATS, corrections: [], now: NOW };
  assert.equal(sanitize({ cleanedText: 'Meeting at 10 about lecture notes.' }, req).cleanedText, text);
  const fixed = 'عندي meeting مع التيم بكرة الساعة 10، ولازم أراجع الـ lecture notes قبلها.';
  assert.equal(sanitize({ cleanedText: fixed }, req).cleanedText, fixed);
  const en = { text: 'Remind me to submit the HCI assignment on Thursday at 9pm', categories: CATS, corrections: [], now: NOW };
  assert.equal(sanitize({ cleanedText: 'Submit HCI.' }, en).cleanedText, en.text);
  assert.equal(sanitize({ cleanedText: 'Remind me to submit the HCI assignment on Thursday at 9 pm.' }, en).cleanedText, 'Remind me to submit the HCI assignment on Thursday at 9 pm.');
});

test('sanitize: newCategory only when Unsorted and not an existing name', () => {
  const req = { text: 'روحت الجيم النهارده', categories: CATS, corrections: [], now: NOW };
  assert.equal(sanitize({ category: 'Unsorted', newCategory: ' Gym ' }, req).newCategory, 'Gym');
  assert.equal(sanitize({ category: 'Personal', newCategory: 'Gym' }, req).newCategory, null);
  assert.equal(sanitize({ category: 'Unsorted', newCategory: 'work' }, req).newCategory, null);
  assert.equal(sanitize({ category: 'Unsorted', newCategory: 'A very long name for a category here' }, req).newCategory, null);
  assert.equal(sanitize({}, req).newCategory, null);
});

test('sanitize: parts must be 2–5 pieces that keep the text', () => {
  const text = 'اشتري عيش ولبن. وكمان لازم اذاكر للامتحان بكرة';
  const req = { text, categories: CATS, corrections: [], now: NOW };
  assert.deepEqual(sanitize({ parts: ['اشتري عيش ولبن.', 'وكمان لازم اذاكر للامتحان بكرة'] }, req).parts, ['اشتري عيش ولبن.', 'وكمان لازم اذاكر للامتحان بكرة']);
  assert.deepEqual(sanitize({ parts: [text] }, req).parts, []);
  assert.deepEqual(sanitize({ parts: ['bread', 'exam'] }, req).parts, []);
  assert.deepEqual(sanitize({}, req).parts, []);
});

test('prompt includes categories, corrections and now', () => {
  const [sys] = buildMessages({ text: 'x', categories: CATS, corrections: [{ text: 'هدية لماما', category: 'Family' }], now: NOW });
  assert.match(sys.content, /"University"/);
  assert.match(sys.content, /"Unsorted"/);
  assert.match(sys.content, /هدية لماما/);
  assert.ok(sys.content.includes(NOW));
});

// ---- handlers + error shape ----

test('handlers return the error shape for bad requests', async () => {
  for (const [h, body] of [[transcribeHandler, { mimeType: 'audio/m4a' }], [categorizeHandler, { text: '' }]] as const) {
    const { res, out } = fakeRes();
    await h({ method: 'POST', body }, res);
    assert.equal(out.status, 400);
    assert.equal(out.body.error.code, 'bad_request');
    assert.equal(typeof out.body.error.message, 'string');
  }
});

test('GET returns 405 with the error shape', async () => {
  const { res, out } = fakeRes();
  await categorizeHandler({ method: 'GET' }, res);
  assert.equal(out.status, 405);
  assert.equal(out.headers.Allow, 'POST');
  assert.equal(out.body.error.code, 'method_not_allowed');
});

test('OPTIONS preflight → 204 with CORS headers; every response allows any origin', async () => {
  const pre = fakeRes();
  await categorizeHandler({ method: 'OPTIONS' }, pre.res);
  assert.equal(pre.out.status, 204);
  assert.equal(pre.out.headers['Access-Control-Allow-Origin'], '*');
  assert.match(pre.out.headers['Access-Control-Allow-Methods'], /POST/);
  const bad = fakeRes();
  await categorizeHandler({ method: 'POST', body: { text: '' } }, bad.res);
  assert.equal(bad.out.headers['Access-Control-Allow-Origin'], '*');
});

test('provider 429 → HTTP 429 rate_limited, other provider errors → 502', async () => {
  for (const [status, expected, code] of [[429, 429, 'rate_limited'], [500, 502, 'provider_failed'], [null, 502, 'provider_failed']] as const) {
    const h = postHandler(async () => { throw new ProviderError('Groq', status, 'boom'); });
    const { res, out } = fakeRes();
    await h({ method: 'POST', body: {} }, res);
    assert.equal(out.status, expected);
    assert.equal(out.body.error.code, code);
  }
});

test('missing key → 500 server_misconfigured (no key leaked)', async () => {
  const saved = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  const { res, out } = fakeRes();
  await categorizeHandler({ method: 'POST', body: { text: 'hi', categories: CATS, corrections: [], now: NOW } }, res);
  if (saved !== undefined) process.env.GROQ_API_KEY = saved;
  assert.equal(out.status, 500);
  assert.equal(out.body.error.code, 'server_misconfigured');
});

// ---- several keys per provider ----

test('withKeys moves to the next key on quota/rate-limit/bad-key errors and remembers the working one', async () => {
  process.env.TEST_KEYS = 'used-up, good';
  const tried: string[] = [];
  const call = async (key: string) => {
    tried.push(key);
    if (key === 'used-up') throw new ProviderError('Test', 429, 'quota');
    return `ok with ${key}`;
  };
  assert.equal(await withKeys('TEST_KEYS', call), 'ok with good');
  assert.equal(await withKeys('TEST_KEYS', call), 'ok with good');
  assert.deepEqual(tried, ['used-up', 'good', 'good']); // the second request starts with the key that worked
});

test('withKeys does not switch keys on other errors, and throws the last error when all keys fail', async () => {
  process.env.TEST_KEYS2 = 'a,b';
  const tried: string[] = [];
  await assert.rejects(
    withKeys('TEST_KEYS2', async (k) => {
      tried.push(k);
      throw new ProviderError('Test', 400, 'bad audio');
    }),
    (e: any) => e.status === 400,
  );
  assert.deepEqual(tried, ['a']);
  await assert.rejects(
    withKeys('TEST_KEYS2', async () => {
      throw new ProviderError('Test', 401, 'bad key');
    }),
    (e: any) => e.status === 401,
  );
  delete process.env.TEST_KEYS3;
  await assert.rejects(withKeys('TEST_KEYS3', async () => 'x'), (e: any) => e.code === 'server_misconfigured');
});

test('tidyTranscript removes sound markers', () => {
  assert.equal(tidyTranscript('مع التيم و<hesitation> عايزة بعد المغرب [noise] .'), 'مع التيم و عايزة بعد المغرب.');
  assert.equal(tidyTranscript('plain text'), 'plain text');
});
