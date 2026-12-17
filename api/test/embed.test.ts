// Unit tests for /embed with a fake embedder (no key or network needed). Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ProviderError } from '../lib/errors';
import { postHandler, type Res } from '../lib/http';
import { embed, pickEmbedder } from '../lib/embedding';
import { checkVectors, toUnitLength, type Embedder } from '../lib/embedding/embedder';
import { GeminiEmbedder } from '../lib/embedding/gemini';
import { parseEmbed } from '../lib/validate';
import embedHandler from '../api/v1/embed';

function fakeRes() {
  const out: { status: number; body: any } = { status: 0, body: undefined };
  const res: Res = {
    status(c) { out.status = c; return res; },
    json(b) { out.body = b; },
    end() {},
    setHeader() {},
  };
  return { res, out };
}

const fakeEmbedder = (fn: (texts: string[]) => number[][]): Embedder => ({
  name: 'fake',
  embed: async (texts) => ({ vectors: fn(texts), model: 'fake-model' }),
});

// ---- validation ----

test('parseEmbed accepts 1–50 texts and a valid kind', () => {
  assert.deepEqual(parseEmbed({ texts: ['exam'], kind: 'query' }), { texts: ['exam'], kind: 'query' });
  assert.equal(parseEmbed({ texts: Array(50).fill('x'), kind: 'document' }).texts.length, 50);
});

test('parseEmbed rejects bad input with a clear message', () => {
  const bad = (b: Record<string, unknown>, status = 400) =>
    assert.throws(() => parseEmbed(b), (e: any) => e.status === status);
  bad({ texts: ['a'], kind: 'other' });
  bad({ texts: ['a'] });
  bad({ texts: [], kind: 'query' });
  bad({ texts: 'exam', kind: 'query' });
  bad({ texts: ['ok', '   '], kind: 'query' });
  bad({ texts: ['ok', 5], kind: 'query' });
  bad({ texts: Array(51).fill('x'), kind: 'document' });
  assert.throws(() => parseEmbed({ texts: ['x'.repeat(2001)], kind: 'document' }), (e: any) => e.code === 'too_large');
  assert.doesNotThrow(() => parseEmbed({ texts: ['x'.repeat(2000)], kind: 'document' }));
});

// ---- provider answer checks ----

test('toUnitLength scales to length 1 and leaves a zero vector alone', () => {
  const v = toUnitLength([3, 4]);
  assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-9);
  assert.deepEqual(toUnitLength([0, 0]), [0, 0]);
});

test('checkVectors rejects a wrong count or non-numeric vectors as provider errors', () => {
  assert.throws(() => checkVectors('Gemini', [[1, 2]], 2), (e: any) => e instanceof ProviderError);
  assert.throws(() => checkVectors('Gemini', undefined, 1), (e: any) => e instanceof ProviderError);
  assert.throws(() => checkVectors('Gemini', [['a']], 1), (e: any) => e instanceof ProviderError);
  assert.throws(() => checkVectors('Gemini', [[]], 1), (e: any) => e instanceof ProviderError);
  const ok = checkVectors('Gemini', [[3, 4], [0, 2]], 2);
  assert.ok(ok.every((v) => Math.abs(Math.hypot(...v) - 1) < 1e-9));
});

// ---- provider choice ----

test('EMBEDDER env picks the provider; unknown value is a server error', () => {
  assert.equal(pickEmbedder(undefined).name, 'gemini');
  assert.equal(pickEmbedder('gemini').name, 'gemini');
  assert.throws(() => pickEmbedder('nope'), (e: any) => e.code === 'server_misconfigured' && e.status === 500);
});

test('embed() passes texts and kind to the embedder', async () => {
  let seen: unknown;
  const e: Embedder = { name: 'fake', embed: async (t, k) => { seen = [t, k]; return { vectors: [[1]], model: 'm' }; } };
  const r = await embed({ texts: ['a'], kind: 'query' }, e);
  assert.deepEqual(seen, [['a'], 'query']);
  assert.deepEqual(r, { vectors: [[1]], model: 'm' });
});

// ---- Gemini request/response shape (fetch is faked) ----

test('GeminiEmbedder sends the right request and returns unit vectors with the model name', async () => {
  const realFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = 'test-key';
  let url = '', headers: any, body: any;
  globalThis.fetch = (async (u: any, init: any) => {
    url = String(u); headers = init.headers; body = JSON.parse(init.body);
    return new Response(JSON.stringify({ embeddings: [{ values: [3, 4] }, { values: [0, 5] }] }), { status: 200 });
  }) as typeof fetch;
  try {
    const r = await new GeminiEmbedder('gemini-embedding-001').embed(['exam', 'عيش'], 'query');
    assert.match(url, /models\/gemini-embedding-001:batchEmbedContents$/);
    assert.equal(headers['x-goog-api-key'], 'test-key');
    assert.equal(body.requests.length, 2);
    assert.equal(body.requests[0].taskType, 'RETRIEVAL_QUERY');
    assert.equal(body.requests[0].outputDimensionality, 768);
    assert.equal(body.requests[1].content.parts[0].text, 'عيش');
    assert.equal(r.model, 'gemini-embedding-001@768');
    assert.deepEqual(r.vectors, [[0.6, 0.8], [0, 1]]);
    await new GeminiEmbedder('gemini-embedding-001').embed(['a'], 'document').catch(() => {});
    assert.equal(body.requests[0].taskType, 'RETRIEVAL_DOCUMENT');
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ---- handler + error shape ----

test('embed handler returns vectors and model', async () => {
  const h = postHandler(async (b) => embed(parseEmbed(b), fakeEmbedder((t) => t.map(() => [1, 0]))));
  const { res, out } = fakeRes();
  await h({ method: 'POST', body: { texts: ['a', 'b'], kind: 'document' } }, res);
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { vectors: [[1, 0], [1, 0]], model: 'fake-model' });
});

test('embed handler: bad request → 400 error shape, GET → 405, missing key → 500 without leaking', async () => {
  let r = fakeRes();
  await embedHandler({ method: 'POST', body: { texts: [], kind: 'query' } }, r.res);
  assert.equal(r.out.status, 400);
  assert.equal(r.out.body.error.code, 'bad_request');

  r = fakeRes();
  await embedHandler({ method: 'GET' }, r.res);
  assert.equal(r.out.status, 405);

  const saved = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    r = fakeRes();
    await embedHandler({ method: 'POST', body: { texts: ['a'], kind: 'query' } }, r.res);
    assert.equal(r.out.status, 500);
    assert.equal(r.out.body.error.code, 'server_misconfigured');
  } finally {
    if (saved) process.env.GEMINI_API_KEY = saved;
  }
});

test('provider 429 → HTTP 429 rate_limited; other provider errors → 502', async () => {
  const run = async (status: number | null) => {
    const h = postHandler(async (b) => embed(parseEmbed(b), { name: 'fake', embed: async () => { throw new ProviderError('Gemini', status, 'x'); } }));
    const { res, out } = fakeRes();
    await h({ method: 'POST', body: { texts: ['a'], kind: 'query' } }, res);
    return out;
  };
  const a = await run(429);
  assert.equal(a.status, 429);
  assert.equal(a.body.error.code, 'rate_limited');
  const b = await run(500);
  assert.equal(b.status, 502);
  assert.equal(b.body.error.code, 'provider_failed');
});
