// POST /api/v1/push — called ONLY by the scheduler (QStash) at a reminder's time; not for the app.
// Web-standard handler (Request → Response) because the signature is checked against the exact raw body.
// 200 = done (sent, hopped again, or the browser unsubscribed); 401 = not from QStash; 5xx = QStash retries.
import { AppError, ProviderError } from '../../lib/errors';
import { defaultPusher, defaultScheduler, deliver } from '../../lib/reminders';
import type { Delivery, Pusher, Scheduler } from '../../lib/reminders/ports';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function handlePush(request: Request, scheduler: Scheduler = defaultScheduler(), pusher: Pusher = defaultPusher()) {
  try {
    const raw = await request.text();
    await scheduler.verify(raw, request.headers.get('Upstash-Signature'));
    const delivery = JSON.parse(raw) as Delivery;
    return json(200, { result: await deliver(delivery, scheduler, pusher) });
  } catch (err) {
    if (err instanceof AppError) return json(err.status, { error: { code: err.code, message: err.message } });
    const message = err instanceof ProviderError ? `${err.provider} failed${err.status ? ` (HTTP ${err.status})` : ''}.` : 'Push failed.';
    return json(502, { error: { code: 'provider_failed', message } });
  }
}

export function POST(request: Request) {
  return handlePush(request);
}
