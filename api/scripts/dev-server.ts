// Local server that runs the same handlers as Vercel, without a Vercel account.
// Usage (from api/): npm run dev   → http://localhost:3000/api/v1/transcribe, /categorize, /embed, /reminders
// and /reminders/cancel (/push is only called by QStash, which can't reach localhost).
// Reads keys from api/.env. For the real Vercel runtime locally, use `npx vercel dev` instead.
import { createServer } from 'node:http';
import categorize from '../api/v1/categorize';
import embed from '../api/v1/embed';
import cancelReminder from '../api/v1/reminders/cancel';
import scheduleReminder from '../api/v1/reminders/index';
import transcribe from '../api/v1/transcribe';
import type { Handler, Res } from '../lib/http';

const routes: Record<string, Handler> = {
  '/api/v1/transcribe': transcribe,
  '/api/v1/categorize': categorize,
  '/api/v1/embed': embed,
  '/api/v1/reminders': scheduleReminder,
  '/api/v1/reminders/cancel': cancelReminder,
};
const MAX_BODY = 4_500_000; // same as Vercel

const server = createServer(async (req, res) => {
  const handler = routes[(req.url ?? '').split('?')[0]];
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };
  if (!handler) return send(404, { error: { code: 'not_found', message: 'Unknown route.' } });

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) return send(413, { error: { code: 'too_large', message: 'Body over 4.5 MB.' } });
    chunks.push(c as Buffer);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  let body: unknown = raw;
  if ((req.headers['content-type'] ?? '').includes('application/json')) {
    try {
      body = raw ? JSON.parse(raw) : undefined;
    } catch {
      return send(400, { error: { code: 'bad_request', message: 'Body must be JSON.' } });
    }
  }

  let status = 200;
  const r: Res = {
    status(code) {
      status = code;
      return r;
    },
    json(b) {
      send(status, b);
    },
    end() {
      res.writeHead(status);
      res.end();
    },
    setHeader(name, value) {
      res.setHeader(name, value);
    },
  };
  const started = Date.now();
  await handler({ method: req.method, body }, r);
  console.log(`${req.method} ${req.url} → ${status} (${Date.now() - started} ms)`);
});

const port = Number(process.env.PORT) || 3000;
server.listen(port, () => {
  console.log(`VoiceNest API on http://localhost:${port}`);
  for (const k of ['COHERE_API_KEY', 'GROQ_API_KEY', 'GEMINI_API_KEY']) if (!process.env[k]) console.warn(`  ⚠ ${k} is not set (put it in api/.env)`);
});
