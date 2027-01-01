/** Cloudflare Workers entry: serves /api/* and runs the scheduled cron job. */
import { fromEnv } from './env.js';

interface WorkerCtx {
  waitUntil(promise: Promise<unknown>): void;
}
interface WorkerEnv extends Record<string, string | undefined> {
  CRON_SECRET?: string;
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: WorkerCtx): Promise<Response> {
    const app = await fromEnv(p => ctx.waitUntil(p), { ...env, NODE_ENV: env.NODE_ENV || 'production' });
    const res = await app.fetch(request);
    const out = new Response(res.body, res);
    out.headers.set(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
    out.headers.set('X-Frame-Options', 'DENY');
    out.headers.set('X-Content-Type-Options', 'nosniff');
    out.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    out.headers.set('Strict-Transport-Security', 'max-age=31536000');
    return out;
  },
  async scheduled(_event: unknown, env: WorkerEnv, ctx: WorkerCtx): Promise<void> {
    const app = await fromEnv(p => ctx.waitUntil(p), { ...env, NODE_ENV: env.NODE_ENV || 'production' });
    const base = (env.APP_URL || 'http://localhost').replace(/\/$/, '');
    ctx.waitUntil(
      Promise.resolve(
        app.fetch(
          new Request(`${base}/api/cron`, {
            headers: env.CRON_SECRET ? { authorization: `Bearer ${env.CRON_SECRET}` } : {},
          }),
        ),
      ),
    );
  },
};
