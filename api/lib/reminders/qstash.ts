// Scheduler on Upstash QStash (free plan: 1,000 messages a day, delays of at most 7 days).
// Env: QSTASH_TOKEN (and QSTASH_URL if the console shows a regional one), QSTASH_CURRENT_SIGNING_KEY,
// QSTASH_NEXT_SIGNING_KEY. API_PUBLIC_URL is this server's address, where QStash delivers.
import { Client, Receiver } from '@upstash/qstash';
import { AppError, ProviderError } from '../errors';
import { keysOf } from '../http';
import type { Delivery, Scheduler } from './ports';

export const DEFAULT_PUBLIC_URL = 'https://voicenest-api-orcin.vercel.app';
export const pushUrl = () => `${(process.env.API_PUBLIC_URL || DEFAULT_PUBLIC_URL).replace(/\/+$/, '')}/api/v1/push`;

export class QStashScheduler implements Scheduler {
  private client() {
    const [token] = keysOf('QSTASH_TOKEN');
    return new Client({ token, ...(process.env.QSTASH_URL && { baseUrl: process.env.QSTASH_URL }) });
  }

  async schedule(delivery: Delivery, notBefore: Date): Promise<void> {
    const client = this.client(); // outside try: a missing QSTASH_TOKEN is a 500 server_misconfigured, not a 502
    try {
      await client.publishJSON({
        url: pushUrl(),
        body: delivery,
        notBefore: Math.floor(notBefore.getTime() / 1000),
        label: delivery.id,
        retries: 3,
      });
    } catch (err) {
      throw new ProviderError('QStash', statusOf(err), err instanceof Error ? err.message : 'publish failed');
    }
  }

  async cancel(id: string): Promise<void> {
    const client = this.client();
    try {
      await client.messages.cancel({ filter: { label: id } });
    } catch (err) {
      throw new ProviderError('QStash', statusOf(err), err instanceof Error ? err.message : 'cancel failed');
    }
  }

  async verify(rawBody: string, signature: string | null): Promise<void> {
    const [currentSigningKey] = keysOf('QSTASH_CURRENT_SIGNING_KEY');
    const [nextSigningKey] = keysOf('QSTASH_NEXT_SIGNING_KEY');
    if (!signature) throw new AppError(401, 'unauthorized', 'Missing Upstash-Signature.');
    try {
      // url: the address we published to (the SDK says never request.url).
      await new Receiver({ currentSigningKey, nextSigningKey, devMode: false }).verify({ signature, body: rawBody, url: pushUrl() });
    } catch {
      throw new AppError(401, 'unauthorized', 'Bad Upstash-Signature.');
    }
  }
}

function statusOf(err: unknown): number | null {
  const s = (err as { status?: unknown })?.status;
  return typeof s === 'number' ? s : null;
}
