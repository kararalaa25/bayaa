import { createApp, type AppEnv } from './app.js';
import { brainFromEnv, demoBrain } from './brains.js';
import { instagram } from './instagram.js';
import { whatsapp } from './whatsapp.js';
import { mailer, pusher } from './notify.js';
import { pgStore } from './pg.js';
import { MemoryStore } from './store.js';
import { seed } from './seed.js';

export async function fromEnv(
  background?: AppEnv['background'],
  e: Record<string, string | undefined> = process.env,
) {
  const prod = e.NODE_ENV === 'production' || !!e.VERCEL;
  if (prod)
    for (const k of ['DATABASE_URL', 'APP_SECRET', 'APP_URL', 'CRON_SECRET'])
      if (!e[k]) throw new Error(`Set ${k}`);
  const brain = brainFromEnv(e);
  // Fine for looking around online, but never let the simple rules talk to real Instagram customers.
  if (prod && !brain && e.IG_APP_ID)
    throw new Error('Set an AI key, such as ANTHROPIC_API_KEY, before connecting Instagram');
  const baseUrl = (e.APP_URL || 'http://localhost:5173').replace(/\/$/, '');
  const store = e.DATABASE_URL ? pgStore(e.DATABASE_URL) : new MemoryStore();
  let demoUser: string | undefined;
  if (!e.DATABASE_URL) {
    demoUser = await seed(store);
    console.log('No DATABASE_URL: running on sample data in memory, signed in automatically.');
  }
  if (!brain) console.log('No AI key: replies come from simple built-in rules.');
  const vapid =
    e.VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY
      ? {
          publicKey: e.VAPID_PUBLIC_KEY,
          privateKey: e.VAPID_PRIVATE_KEY,
          subject: e.VAPID_SUBJECT || (baseUrl.startsWith('https') ? baseUrl : 'mailto:local@example.com'),
        }
      : null;
  return createApp({
    notify: vapid ? pusher(store, vapid) : undefined,
    pushKey: vapid?.publicKey,
    contact: e.CONTACT_WHATSAPP || undefined,
    mail: e.RESEND_API_KEY && e.MAIL_FROM ? mailer(e.RESEND_API_KEY, e.MAIL_FROM) : undefined,
    admins: demoUser
      ? ['demo@example.com']
      : (e.ADMIN_EMAILS ?? '')
          .split(',')
          .map(x => x.trim().toLowerCase())
          .filter(Boolean),
    store,
    baseUrl,
    background,
    demoUser,
    waitMs: 1500,
    cronSecret: e.CRON_SECRET,
    secret: e.APP_SECRET || 'local-development-only',
    brain: brain ?? demoBrain,
    ig:
      e.IG_APP_ID && e.IG_APP_SECRET && e.IG_VERIFY_TOKEN
        ? instagram({
            appId: e.IG_APP_ID,
            appSecret: e.IG_APP_SECRET,
            verifyToken: e.IG_VERIFY_TOKEN,
            configId: e.IG_CONFIG_ID || undefined,
            redirectUri: `${baseUrl}/api/instagram/callback`,
          })
        : undefined,
    wa:
      e.WHATSAPP_TOKEN && e.WHATSAPP_PHONE_ID && e.IG_APP_SECRET && e.IG_VERIFY_TOKEN
        ? whatsapp({
            token: e.WHATSAPP_TOKEN,
            phoneId: e.WHATSAPP_PHONE_ID,
            appSecret: e.IG_APP_SECRET,
            verifyToken: e.IG_VERIFY_TOKEN,
            orderTemplate: e.WHATSAPP_ORDER_TEMPLATE || undefined,
            orderTemplateButtons: e.WHATSAPP_ORDER_TEMPLATE_BUTTONS === 'true',
            alertTemplate: e.WHATSAPP_ALERT_TEMPLATE || undefined,
            orderTemplateLang: e.WHATSAPP_ORDER_TEMPLATE_LANG || 'ar',
          })
        : undefined,
  });
}
