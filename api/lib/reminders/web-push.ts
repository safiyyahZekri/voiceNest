// Pusher on the web-push library: encrypts the payload for the browser and signs with our VAPID keys.
// Env: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (make a pair with `npx web-push generate-vapid-keys`; the
// public one also goes in app/src/lib/config.ts), VAPID_SUBJECT (default: this server's https address).
import webpush from 'web-push';
import { ProviderError } from '../errors';
import { keysOf } from '../http';
import type { PushSubscriptionJSON } from '../types';
import type { PushPayload, Pusher } from './ports';
import { DEFAULT_PUBLIC_URL } from './qstash';

export class WebPusher implements Pusher {
  async send(subscription: PushSubscriptionJSON, payload: PushPayload): Promise<'sent' | 'gone'> {
    const [publicKey] = keysOf('VAPID_PUBLIC_KEY');
    const [privateKey] = keysOf('VAPID_PRIVATE_KEY');
    const subject = process.env.VAPID_SUBJECT || process.env.API_PUBLIC_URL || DEFAULT_PUBLIC_URL;
    try {
      await webpush.sendNotification(subscription, JSON.stringify(payload), {
        vapidDetails: { subject, publicKey, privateKey },
        TTL: 6 * 3600, // a phone that's off for a while still gets it within 6 h
        urgency: 'high',
      });
      return 'sent';
    } catch (err) {
      const status = (err as { statusCode?: unknown })?.statusCode;
      if (status === 404 || status === 410) return 'gone';
      throw new ProviderError('Web Push', typeof status === 'number' ? status : null, err instanceof Error ? err.message : 'send failed');
    }
  }
}
