import * as webpush from 'web-push';
import type { Store } from './store.js';
import type { Notice } from './types.js';

/** Phone and browser notifications. A device that has gone away is forgotten. */
export function pusher(store: Store, keys: { publicKey: string; privateKey: string; subject: string }) {
  webpush.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);
  return async (shopId: string, n: Notice) => {
    const subs = await store.list('push_subs', { shop_id: shopId }, { limit: 50 });
    await Promise.all(
      subs.map(s =>
        webpush
          .sendNotification(s.sub, JSON.stringify(n), { TTL: 3600, urgency: 'high', timeout: 8000 })
          .catch(async (e: any) => {
            if (e.statusCode === 404 || e.statusCode === 410) await store.del('push_subs', { id: s.id });
            else console.error('push', e.statusCode ?? e.message);
          }),
      ),
    );
  };
}

export function mailer(key: string, from: string, f: typeof fetch = fetch) {
  return async (to: string, subject: string, text: string) => {
    const r = await f('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to, subject, text }),
    });
    if (!r.ok) throw new Error(`mail ${r.status}: ${(await r.text()).slice(0, 200)}`);
  };
}
