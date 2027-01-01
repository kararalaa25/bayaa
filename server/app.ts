import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { checkPassword, hashPassword, randomToken, readState, seal, sha256, signState } from './crypto.js';
import { engine, usagePeriod, type Env } from './engine.js';
import { priceOrder } from './agent.js';
import { normWaPhone, normWaPhones } from './whatsapp.js';
import { uid } from './store.js';
import { GOVS, INFO_KEYS, PLANS, planEnd, planOver, type Info, type Plan, type Row } from './types.js';

export interface AppEnv extends Env {
  baseUrl: string;
  cronSecret?: string;
  background?: (p: Promise<unknown>) => void;
  demoUser?: string;
  admins?: string[];
  mail?: (to: string, subject: string, text: string) => Promise<void>;
  pushKey?: string;
  contact?: string;
}
type V = { Variables: { user: Row; shop: Row; role: string } };
const DAY = 864e5;
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v: unknown) => {
  const n = Math.round(Number(v));
  return v === null || v === '' || v === undefined || !Number.isFinite(n) || n < 0 || n > 1e12 ? null : n;
};
const list = (v: unknown) =>
  (Array.isArray(v) ? v : str(v, 2000).split(/[،,\n]/))
    .map(x => str(x, 80))
    .filter(Boolean)
    .slice(0, 40);

export function createApp(env: AppEnv) {
  const { store, ig } = env,
    eng = engine(env),
    now = env.now ?? Date.now;
  const later = env.background ?? (p => void p.catch(e => console.error(e)));
  const secure = env.baseUrl.startsWith('https');
  const app = new Hono<V>();
  const body = async (c: Context) => (await c.req.json().catch(() => ({}))) as Row;
  const fail = (
    c: Context,
    error: string,
    status: 400 | 401 | 403 | 404 | 409 | 429 = 400,
    extra: Row = {},
  ) => c.json({ error, ...extra }, status);

  app.onError((e, c) => {
    console.error('api error:', e instanceof Error ? e.message : String(e), e);
    return c.json({ error: 'server' }, 500);
  });

  /** ---------- Called by Meta and the scheduler ---------- */
  app.get('/api/webhooks/instagram', c => {
    const q = c.req.query();
    return ig && q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === ig.verifyToken
      ? c.text(q['hub.challenge'] ?? '')
      : c.text('forbidden', 403);
  });
  app.post('/api/webhooks/instagram', async c => {
    const raw = await c.req.text();
    if (!ig || !(await ig.validSignature(raw, c.req.header('x-hub-signature-256'))))
      return c.text('bad signature', 401);
    later(eng.webhook(JSON.parse(raw))); // answer Meta at once, work afterwards
    return c.text('ok');
  });
  /** WhatsApp Cloud API webhook: lets shop owners approve or reject orders right from WhatsApp. */
  app.get('/api/webhooks/whatsapp', c => {
    const q = c.req.query(),
      wa = env.wa;
    return wa && q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === wa.verifyToken
      ? c.text(q['hub.challenge'] ?? '')
      : c.text('forbidden', 403);
  });
  app.post('/api/webhooks/whatsapp', async c => {
    const wa = env.wa,
      raw = await c.req.text();
    if (!wa || !(await wa.validSignature(raw, c.req.header('x-hub-signature-256'))))
      return c.text('bad signature', 401);
    const data = JSON.parse(raw) as Row;
    later(
      (async () => {
        for (const entry of (data.entry ?? []) as Row[])
          for (const ch of (entry.changes ?? []) as Row[]) {
            if (ch.field === 'message_template_status_update' && ch.value) {
              console.info(
                'whatsapp template status:',
                ch.value.message_template_name,
                ch.value.event,
                ch.value.reason ?? '',
              );
              continue;
            }
            for (const st of (ch.value?.statuses ?? []) as Row[]) {
              const wamid = String(st.id ?? '');
              const status = String(st.status ?? '');
              if (!wamid || !['sent', 'delivered', 'read', 'failed'].includes(status)) continue;
              const err =
                Array.isArray(st.errors) && st.errors[0]
                  ? `${st.errors[0].code ?? ''} ${st.errors[0].title ?? st.errors[0].message ?? ''}`.trim()
                  : null;
              await store.update(
                'wa_deliveries',
                { wamid },
                { status, ...(err ? { error: err } : {}), updated_at: now() },
              );
            }
            for (const msg of (ch.value?.messages ?? []) as Row[]) {
              const from = normWaPhone(String(msg.from ?? ''));
              if (!from) continue;
              const metaPhoneId = String(ch.value?.metadata?.phone_number_id ?? '');
              const waCh = metaPhoneId ? await store.get('wa_channels', { phone_id: metaPhoneId }) : null;
              const creds = waCh
                ? {
                    phoneId: waCh.phone_id,
                    token: await import('./crypto.js').then(m => m.open(env.secret, waCh.token_enc)),
                  }
                : undefined;
              let shop = waCh ? await store.get('shops', { id: waCh.shop_id }) : null;
              if (!shop) {
                const shops = await store.list('shops', { created_at: { gte: 0 } }, { limit: 2000 });
                shop = shops.find(s => normWaPhones(s.owner_phone).includes(from)) ?? null;
              }
              if (!shop) continue;
              const isOwner = normWaPhones(shop.owner_phone).includes(from);
              const btnId = String(msg.interactive?.button_reply?.id ?? msg.button?.payload ?? '');
              let orderId = '',
                action: 'accepted' | 'rejected' | '' = '';
              if (btnId.startsWith('accept:')) {
                orderId = btnId.slice(7);
                action = 'accepted';
              } else if (btnId.startsWith('reject:')) {
                orderId = btnId.slice(7);
                action = 'rejected';
              } else if (isOwner) {
                const txt = String(msg.text?.body ?? '').trim();
                if (/^(موافق|قبول|اقبل|accept|yes)$/i.test(txt)) action = 'accepted';
                else if (/^(رفض|مرفوض|ارفض|reject|no)$/i.test(txt)) action = 'rejected';
                if (action) {
                  const [latest] = await store.list(
                    'orders',
                    { shop_id: shop.id, status: 'new' },
                    { order: '-created_at', limit: 1 },
                  );
                  orderId = latest?.id ?? '';
                }
              }
              if (orderId && action) {
                const res = await eng.moveOrder(shop.id, orderId, action);
                if (res.error)
                  await wa.sendText(
                    from,
                    res.error === 'stock'
                      ? `ما كدرنا نقبل الطلب: المخزون خلص (${res.product}).`
                      : 'هذا الطلب متعاملين وياه من قبل.',
                    creds,
                  );
                else
                  await wa.sendText(
                    from,
                    action === 'accepted'
                      ? `تم قبول الطلب #${res.order!.num} وإرسال تأكيد للزبون.`
                      : `تم رفض الطلب #${res.order!.num} وإبلاغ الزبون.`,
                    creds,
                  );
                continue;
              }
              if (waCh && msg.type === 'text' && msg.text?.body) {
                const contact = ((ch.value?.contacts ?? []) as Row[]).find(x => x.wa_id === msg.from);
                await eng.waMessage(
                  shop.id,
                  from,
                  String(msg.id ?? ''),
                  String(msg.text.body),
                  contact?.profile?.name ? String(contact.profile.name) : undefined,
                );
              }
            }
          }
      })(),
    );
    return c.text('ok');
  });
  const removeByMeta = async (c: Context) => {
    const r = ig && (await ig.signedRequest(String((await c.req.parseBody()).signed_request ?? '')));
    return r ? String(r.user_id) : null;
  };
  app.post('/api/instagram/deauthorize', async c => {
    const id = await removeByMeta(c);
    if (!id) return c.text('bad signature', 401);
    await store.del('channels', { ig_id: id });
    await store.del('channels', { scoped_id: id });
    return c.text('ok');
  });
  app.post('/api/instagram/data-deletion', async c => {
    const id = await removeByMeta(c);
    if (!id) return c.text('bad signature', 401);
    const ch =
      (await store.get('channels', { ig_id: id })) ?? (await store.get('channels', { scoped_id: id }));
    if (ch) {
      await store.del('customers', { shop_id: ch.shop_id });
      await store.del('channels', { id: ch.id });
    }
    await store.del('customers', { ig_id: id });
    const code = (await sha256(id)).slice(0, 12);
    return c.json({ url: `${env.baseUrl}/privacy#deletion`, confirmation_code: code });
  });
  app.get('/api/health', async c => {
    await store.get('shops', { id: '-' });
    return c.json({ ok: true });
  });
  app.get('/api/cron', async c => {
    if (!env.cronSecret || c.req.header('authorization') !== `Bearer ${env.cronSecret}`)
      return c.text('forbidden', 403);
    return c.json(await eng.cron());
  });

  /** Browsers send Origin on writes; one from another site is refused. */
  app.get('/api/media/:id', async c => {
    const m = await store.get('media', { id: c.req.param('id') });
    if (!m) return c.text('Not found', 404);
    const bin = atob(String(m.data));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Response(bytes, {
      headers: {
        'content-type': m.mime,
        'cache-control': 'public, max-age=31536000, immutable',
      },
    });
  });

  app.use('/api/*', async (c, next) => {
    const o = c.req.header('origin');
    if (
      !env.demoUser &&
      c.req.method !== 'GET' &&
      o &&
      new URL(o).host !== new URL(env.baseUrl).host &&
      new URL(o).host !== c.req.header('host')
    )
      return fail(c, 'origin', 403);
    await next();
  });

  /** ---------- Accounts ---------- */
  async function limited(key: string, max: number) {
    const t = now();
    await store.del('attempts', { id: key, reset_at: { lt: t } });
    await store.insert('attempts', { id: key, reset_at: t + 9e5 });
    return !(await store.add('attempts', key, 'count', 1, { max }));
  }
  const ip = (c: Context) => c.req.header('x-forwarded-for')?.split(',')[0].trim() ?? 'local';
  async function startSession(c: Context, userId: string) {
    const token = randomToken();
    await store.insert('sessions', {
      id: await sha256(token),
      user_id: userId,
      expires_at: now() + 30 * DAY,
    });
    setCookie(c, 'sid', token, { httpOnly: true, secure, sameSite: 'Lax', path: '/', maxAge: 30 * 86400 });
  }
  app.post('/api/auth/signup', async c => {
    const b = await body(c),
      email = str(b.email, 200).toLowerCase(),
      name = str(b.name, 80),
      shop = str(b.shop, 80);
    if (!/^\S+@\S+\.\S+$/.test(email)) return fail(c, 'email');
    if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 200)
      return fail(c, 'password');
    if (!name || (!shop && !b.invite)) return fail(c, 'name');
    if (await limited('signup:' + ip(c), 10)) return fail(c, 'slow_down', 429);
    const inv = b.invite
      ? await store.get('invites', { id: await sha256(String(b.invite)), expires_at: { gte: now() } })
      : null;
    if (b.invite && !inv) return fail(c, 'invite');
    const user = await store.insert('users', {
      id: uid(),
      email,
      name,
      pass: await hashPassword(b.password),
      created_at: now(),
    });
    if (!user) return fail(c, 'email_taken', 409);
    let shopId = inv?.shop_id;
    if (inv) await store.del('invites', { id: inv.id });
    else {
      shopId = uid();
      await store.insert('shops', {
        id: shopId,
        name: shop,
        owner_phone: b.phone ? normWaPhone(str(b.phone, 30)) : null,
        created_at: now(),
      });
    }
    await store.insert('members', {
      id: uid(),
      shop_id: shopId,
      user_id: user.id,
      role: inv?.role ?? 'owner',
      created_at: now(),
    });
    await startSession(c, user.id);
    return c.json({ ok: true });
  });
  app.post('/api/auth/login', async c => {
    const b = await body(c),
      email = str(b.email, 200).toLowerCase();
    if ((await limited('login:' + email, 10)) || (await limited('login:' + ip(c), 50)))
      return fail(c, 'slow_down', 429);
    const user = await store.get('users', { email });
    const good = await checkPassword(
      String(b.password ?? '').slice(0, 200),
      user?.pass ?? '100000.AAAAAAAAAAAAAAAAAAAAAA.x',
    );
    if (!user || !good) return fail(c, 'login', 401);
    await startSession(c, user.id);
    return c.json({ ok: true });
  });
  app.post('/api/auth/logout', async c => {
    const t = getCookie(c, 'sid');
    if (t) await store.del('sessions', { id: await sha256(t) });
    deleteCookie(c, 'sid', { path: '/' });
    return c.json({ ok: true });
  });

  app.post('/api/auth/forgot', async c => {
    const email = str((await body(c)).email, 200).toLowerCase();
    if ((await limited('forgot:' + ip(c), 10)) || (await limited('forgot:' + email, 3)))
      return fail(c, 'slow_down', 429);
    // Same answer either way, so nobody can find out who has an account.
    later(
      (async () => {
        const user = await store.get('users', { email });
        if (!user) return;
        const token = randomToken();
        await store.insert('resets', { id: await sha256(token), user_id: user.id, expires_at: now() + 36e5 });
        const link = `${env.baseUrl}/reset?token=${token}`;
        if (env.mail)
          await env.mail(
            email,
            'تغيير كلمة مرور بيّاع',
            `هلو ${user.name}،\n\nافتح هذا الرابط حتى تختار كلمة مرور جديدة. يشتغل لمدة ساعة ومرة وحدة:\n${link}\n\nإذا مو إنت اللي طلبته، تجاهل الرسالة.\n\nOpen this link to choose a new password. It works once, for an hour.`,
          );
        else console.log('No email set up. Password reset link:', link);
      })(),
    );
    return c.json({ ok: true });
  });
  const goodPassword = (p: unknown): p is string => typeof p === 'string' && p.length >= 8 && p.length <= 200;
  app.post('/api/auth/reset', async c => {
    const b = await body(c);
    if (!goodPassword(b.password)) return fail(c, 'password');
    if (await limited('reset:' + ip(c), 20)) return fail(c, 'slow_down', 429);
    const id = await sha256(String(b.token ?? '')),
      r = await store.get('resets', { id, expires_at: { gte: now() } });
    if (!r) return fail(c, 'reset');
    await store.update('users', { id: r.user_id }, { pass: await hashPassword(b.password) });
    await store.del('resets', { user_id: r.user_id });
    await store.del('sessions', { user_id: r.user_id });
    await startSession(c, r.user_id);
    return c.json({ ok: true });
  });

  app.use('/api/*', async (c, next) => {
    const t = getCookie(c, 'sid');
    const userId =
      (t && (await store.get('sessions', { id: await sha256(t), expires_at: { gte: now() } }))?.user_id) ||
      env.demoUser;
    const user = userId && (await store.get('users', { id: userId }));
    const m = user && (await store.get('members', { user_id: user.id }));
    if (!user || !m) return fail(c, 'auth', 401);
    c.set('user', user);
    c.set('role', m.role);
    c.set('shop', (await store.get('shops', { id: m.shop_id }))!);
    await next();
  });
  const owner = async (c: Context<V>, next: () => Promise<void>) =>
    c.get('role') === 'owner' ? next() : fail(c, 'owner_only', 403);

  const isAdmin = (c: Context<V>) => !!env.admins?.includes(c.get('user').email);
  app.post('/api/auth/password', async c => {
    const b = await body(c),
      u = c.get('user');
    if (!goodPassword(b.password)) return fail(c, 'password');
    if (await limited('pw:' + u.id, 10)) return fail(c, 'slow_down', 429);
    if (!(await checkPassword(String(b.current ?? '').slice(0, 200), u.pass))) return fail(c, 'current');
    await store.update('users', { id: u.id }, { pass: await hashPassword(b.password) });
    await store.del('sessions', { user_id: u.id });
    await startSession(c, u.id);
    return c.json({ ok: true });
  });

  /** ---------- Phone notifications ---------- */
  const PUSH_HOSTS =
    /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
  app.post('/api/push', async c => {
    const s = (await body(c)).sub;
    let u: URL;
    try {
      u = new URL(s.endpoint);
    } catch {
      return fail(c, 'missing');
    }
    if (u.protocol !== 'https:' || !PUSH_HOSTS.test(u.hostname) || !str(s.keys?.p256dh) || !str(s.keys?.auth))
      return fail(c, 'missing');
    const id = await sha256(s.endpoint);
    await store.del('push_subs', { id });
    await store.insert('push_subs', {
      id,
      user_id: c.get('user').id,
      shop_id: c.get('shop').id,
      sub: { endpoint: s.endpoint, keys: { p256dh: str(s.keys.p256dh), auth: str(s.keys.auth) } },
      created_at: now(),
    });
    later(
      env.notify?.(c.get('shop').id, {
        title: 'الإشعارات اشتغلت',
        body: 'توصلك هنا الطلبات والمحادثات اللي تحتاجك.',
        url: '/app',
      }) ?? Promise.resolve(),
    );
    return c.json({ ok: true });
  });
  app.post('/api/push/remove', async c => {
    await store.del('push_subs', {
      id: await sha256(str((await body(c)).endpoint, 2000)),
      user_id: c.get('user').id,
    });
    return c.json({ ok: true });
  });

  /** ---------- Running the business: every shop, its plan and payment ---------- */
  app.use('/api/admin/*', async (c, next) => (isAdmin(c) ? next() : fail(c, 'missing', 404)));
  app.get('/api/admin/shops', async c => {
    const t = now(),
      all = { created_at: { gte: 0 } };
    const [shops, members, users, channels, orders] = await Promise.all([
      store.list('shops', all, { order: '-created_at', limit: 2000 }),
      store.list('members', { role: 'owner' }),
      store.list('users', all),
      store.list('channels', all),
      store.list('orders', { created_at: { gte: t - 30 * DAY } }, { limit: 50000 }),
    ]);
    const count = new Map<string, number>();
    for (const o of orders) count.set(o.shop_id, (count.get(o.shop_id) ?? 0) + 1);
    const own = new Map(members.map(m => [m.shop_id, m.user_id])),
      usr = new Map(users.map(u => [u.id, u])),
      chn = new Map(channels.map(x => [x.shop_id, x]));
    const rows = shops.map(s => {
      const u = usr.get(own.get(s.id));
      return {
        id: s.id,
        name: s.name,
        owner: u?.name,
        email: u?.email,
        plan: s.plan,
        wanted: s.wanted_plan,
        suspended: s.suspended,
        ...usage(s),
        instagram: chn.get(s.id)?.username ?? null,
        broken: chn.get(s.id)?.status === 'expired',
        orders: count.get(s.id) ?? 0,
        created_at: s.created_at,
      };
    });
    const paying = rows.filter(r => r.plan !== 'trial' && !r.over);
    return c.json({
      rows,
      totals: {
        shops: rows.length,
        paying: paying.length,
        trials: rows.filter(r => r.plan === 'trial' && !r.over).length,
        monthly: paying.reduce((a, r) => a + PLANS[r.plan as Plan].usd, 0),
      },
    });
  });
  app.patch('/api/admin/shops/:id', async c => {
    const b = await body(c),
      s = await store.get('shops', { id: c.req.param('id') }),
      t = now();
    if (!s) return fail(c, 'missing', 404);
    const p: Row = {};
    let action = '';
    if (typeof b.suspended === 'boolean') {
      p.suspended = b.suspended;
      action = b.suspended ? 'suspended' : 'resumed';
    } else if (b.plan === 'trial') {
      const d = Math.max(1, Math.min(60, int(b.days) ?? 7));
      p.plan = 'trial';
      p.paid_until = Math.max(t, planEnd(s) ?? t) + d * DAY;
      action = `trial +${d} days`;
    } else if (Object.hasOwn(PLANS, b.plan)) {
      const m = Math.max(1, Math.min(24, int(b.months) ?? 1)),
        from = s.plan === b.plan && s.paid_until > t ? s.paid_until : t;
      Object.assign(p, {
        plan: b.plan,
        paid_until: from + m * 30 * DAY,
        wanted_plan: null,
        suspended: false,
      });
      action = `${b.plan} for ${m} month(s)`;
    } else return fail(c, 'missing');
    await store.update('shops', { id: s.id }, p);
    await store.insert('admin_log', {
      id: uid(),
      admin: c.get('user').email,
      shop_id: s.id,
      action,
      created_at: t,
    });
    return c.json({ ok: true });
  });
  app.post('/api/plan', owner, async c => {
    const plan = (await body(c)).plan;
    if (!Object.hasOwn(PLANS, plan) || plan === 'trial') return fail(c, 'missing');
    await store.update('shops', { id: c.get('shop').id }, { wanted_plan: plan });
    return c.json({ ok: true });
  });

  const setup = (shop: Row, products: Row[], channel: Row | null, tested: boolean) => {
    const i: Info = shop.info;
    return {
      products: products.length > 0,
      delivery: Object.keys(i.delivery ?? {}).length > 0,
      payment: !!i.payment,
      returns: !!i.returns,
      about: !!(i.about && i.hours),
      test: tested,
      instagram: !!channel,
      whatsapp: !!shop.owner_phone,
    };
  };
  const usage = (shop: Row) => ({
    used: shop.usage_period === usagePeriod(shop, now()) ? shop.usage : 0,
    max: PLANS[shop.plan as Plan].customers,
    ends_at: planEnd(shop),
    over: planOver(shop, now()),
  });

  app.get('/api/me', async c => {
    const s = c.get('shop'),
      u = c.get('user');
    const [channel, waChannel, fbChannel, products, test] = await Promise.all([
      store.get('channels', { shop_id: s.id }),
      store.get('wa_channels', { shop_id: s.id }),
      store.get('fb_channels', { shop_id: s.id }),
      store.list('products', { shop_id: s.id }, { limit: 1 }),
      store.get('conversations', { shop_id: s.id, channel: 'test' }),
    ]);
    return c.json({
      user: { name: u.name, email: u.email, role: c.get('role') },
      shop: {
        id: s.id,
        name: s.name,
        plan: s.plan,
        ai_on: s.ai_on,
        tone: s.tone,
        auto_followup: s.auto_followup,
        owner_phone: s.owner_phone ?? '',
        info: s.info,
      },
      usage: usage(s),
      setup: setup(s, products, channel, !!test),
      can_connect: !!ig,
      demo: !!env.demoUser && u.id === env.demoUser,
      admin: isAdmin(c),
      push_key: env.pushKey ?? null,
      contact: env.contact ?? null,
      wanted_plan: s.wanted_plan,
      channel: channel && {
        username: channel.username,
        status: channel.status,
        expires_at: channel.token_expires_at,
      },
      wa_channel: waChannel && {
        phone_id: waChannel.phone_id,
        display_phone: waChannel.display_phone,
        status: waChannel.status,
      },
      fb_channel: fbChannel && {
        page_id: fbChannel.page_id,
        page_name: fbChannel.page_name,
        status: fbChannel.status,
      },
    });
  });
  app.post('/api/facebook/connect', owner, async c => {
    const b = await body(c),
      pageId = str(b.page_id, 80),
      pageName = str(b.page_name, 120),
      token = str(b.token, 1000);
    if (!pageId || !pageName || !token) return fail(c, 'missing');
    const shopId = c.get('shop').id;
    const other = await store.get('fb_channels', { page_id: pageId });
    if (other && other.shop_id !== shopId) return fail(c, 'taken', 409);
    await store.del('fb_channels', { shop_id: shopId });
    await store.insert('fb_channels', {
      id: uid(),
      shop_id: shopId,
      page_id: pageId,
      page_name: pageName,
      token_enc: await seal(env.secret, token),
      status: 'ok',
      created_at: now(),
    });
    return c.json({ ok: true });
  });
  app.delete('/api/facebook', owner, async c => {
    await store.del('fb_channels', { shop_id: c.get('shop').id });
    return c.json({ ok: true });
  });
  app.post('/api/whatsapp/connect', owner, async c => {
    const b = await body(c),
      phoneId = str(b.phone_id, 80),
      displayPhone = str(b.display_phone, 40),
      token = str(b.token, 1000);
    if (!phoneId || !displayPhone || !token) return fail(c, 'missing');
    const shopId = c.get('shop').id;
    const other = await store.get('wa_channels', { phone_id: phoneId });
    if (other && other.shop_id !== shopId) return fail(c, 'taken', 409);
    await store.del('wa_channels', { shop_id: shopId });
    await store.insert('wa_channels', {
      id: uid(),
      shop_id: shopId,
      phone_id: phoneId,
      display_phone: displayPhone,
      token_enc: await seal(env.secret, token),
      status: 'ok',
      created_at: now(),
    });
    return c.json({ ok: true });
  });
  app.delete('/api/whatsapp', owner, async c => {
    await store.del('wa_channels', { shop_id: c.get('shop').id });
    return c.json({ ok: true });
  });
  app.patch('/api/shop', owner, async c => {
    const b = await body(c),
      p: Row = {},
      s = c.get('shop');
    if (typeof b.ai_on === 'boolean') p.ai_on = b.ai_on;
    if (typeof b.auto_followup === 'boolean') p.auto_followup = b.auto_followup;
    if (['iraqi', 'formal'].includes(b.tone)) p.tone = b.tone;
    if (str(b.name)) p.name = str(b.name, 80);
    if ('owner_phone' in b) {
      const phones = normWaPhones(str(b.owner_phone, 200));
      p.owner_phone = phones.length ? phones.join(', ') : null;
    }
    if (b.info && typeof b.info === 'object') {
      const info: Row = { ...s.info };
      for (const k of INFO_KEYS) if (k in b.info) info[k] = str(b.info[k], 2000);
      if (b.info.delivery && typeof b.info.delivery === 'object') {
        info.delivery = {};
        for (const [g] of GOVS) {
          const f = int(b.info.delivery[g]);
          if (f !== null) info.delivery[g] = f;
        }
      }
      p.info = info;
    }
    if (Object.keys(p).length) await store.update('shops', { id: s.id }, p);
    return c.json({ ok: true });
  });

  /** ---------- Today and inbox ---------- */
  const withCustomers = async (rows: Row[]): Promise<Row[]> => {
    const cs = await store.list('customers', {
      id: [...new Set(rows.map(r => r.customer_id).filter(Boolean))],
    });
    const by = new Map(cs.map(x => [x.id, x]));
    return rows.map(r => ({ ...r, customer: by.get(r.customer_id) ?? null }));
  };
  app.get('/api/today', async c => {
    const s = c.get('shop').id,
      day = Math.floor((now() + 3 * 36e5) / DAY) * DAY - 3 * 36e5;
    const [orders, needs, qs, fu, all, active] = await Promise.all([
      store.list('orders', { shop_id: s, status: 'new' }, { order: 'created_at', limit: 50 }),
      store.list(
        'conversations',
        { shop_id: s, need: ['handoff', 'error', 'quota', 'trial', 'media'] },
        { order: '-last_at', limit: 50 },
      ),
      store.list('questions', { shop_id: s, answer: null }, { order: 'created_at', limit: 50 }),
      store.list('followups', { shop_id: s, status: 'pending' }, { order: '-created_at', limit: 50 }),
      store.list('orders', { shop_id: s, created_at: { gte: day } }),
      store.list('conversations', { shop_id: s, last_in_at: { gte: day } }),
    ]);
    const fc = await withCustomers(await store.list('conversations', { id: fu.map(f => f.conversation_id) }));
    const won = all.filter(o => ['accepted', 'shipped', 'delivered'].includes(o.status));
    return c.json({
      orders,
      needs: await withCustomers(needs),
      questions: qs,
      followups: fu.map(f => ({ ...f, customer: fc.find(x => x.id === f.conversation_id)?.customer })),
      stats: {
        chats: active.filter(x => x.channel !== 'test').length,
        orders: all.length,
        revenue: won.reduce((a, o) => a + o.total, 0),
      },
    });
  });
  app.get('/api/conversations', async c =>
    c.json(
      await withCustomers(
        await store.list('conversations', { shop_id: c.get('shop').id }, { order: '-last_at', limit: 100 }),
      ),
    ),
  );
  const conv = (c: Context<V>) =>
    store.get('conversations', { id: c.req.param('id') ?? '', shop_id: c.get('shop').id });
  async function thread(cv: Row, shop: Row) {
    const [messages, orders, products] = await Promise.all([
      store.list('messages', { conversation_id: cv.id }, { order: '-created_at', limit: 100 }),
      store.list('orders', { conversation_id: cv.id }, { order: '-created_at' }),
      store.list('products', { shop_id: shop.id }),
    ]);
    const draft = cv.draft && { ...cv.draft, ...priceOrder(cv.draft, products, shop.info) };
    return {
      ...cv,
      customer: (await withCustomers([cv]))[0].customer,
      messages: messages.reverse(),
      orders,
      draft,
      closes_at: cv.last_in_at + DAY,
    };
  }
  app.get('/api/conversations/:id', async c => {
    const v = await conv(c);
    return v ? c.json(await thread(v, c.get('shop'))) : fail(c, 'missing', 404);
  });
  app.post('/api/conversations/:id/reply', async c => {
    const v = await conv(c),
      text = str((await body(c)).text, 4000);
    if (!v || !text) return fail(c, 'missing', 404);
    const r = await eng.deliver(v, text, 'owner');
    if (!r.ok) return fail(c, r.error!);
    await store.update('conversations', { id: v.id }, { ai_on: true, need: null, unread: false });
    return c.json({ ok: true });
  });
  app.patch('/api/conversations/:id', async c => {
    const v = await conv(c),
      b = await body(c);
    if (!v) return fail(c, 'missing', 404);
    const p: Row = {};
    if (typeof b.ai_on === 'boolean') {
      p.ai_on = b.ai_on;
      if (b.ai_on) p.need = null;
    }
    if (typeof b.force_ai === 'boolean') {
      p.force_ai = b.force_ai;
      if (b.force_ai) {
        p.ai_on = true;
        p.need = null;
      }
    }
    if (b.read) p.unread = false;
    if (Object.keys(p).length) await store.update('conversations', { id: v.id }, p);
    return c.json({ ok: true });
  });

  /** ---------- Try it: the same engine, no Instagram ---------- */
  app.get('/api/test', async c => {
    const v = await store.get('conversations', { shop_id: c.get('shop').id, channel: 'test' });
    return c.json(v ? await thread(v, c.get('shop')) : null);
  });
  app.post('/api/test', async c => {
    const s = c.get('shop'),
      text = str((await body(c)).text, 1000);
    if (!text) return fail(c, 'missing');
    if (planOver(s, now())) return fail(c, 'trial_over', 403);
    if (await limited('test:' + s.id, 60)) return fail(c, 'slow_down', 429);
    const { conv: v } = await eng.conversation(s.id, 'test', 'test');
    await engine({ ...env, waitMs: 0 }).inbound(s.id, v, { text });
    return c.json(await thread((await store.get('conversations', { id: v.id }))!, s));
  });
  app.delete('/api/test', async c => {
    const cu = await store.get('customers', { shop_id: c.get('shop').id, ig_id: 'test' });
    if (cu) {
      const cv = await store.get('conversations', { customer_id: cu.id });
      if (cv)
        for (const t of ['messages', 'orders', 'questions', 'followups'])
          await store.del(t, { conversation_id: cv.id });
      await store.del('conversations', { customer_id: cu.id });
      await store.del('customers', { id: cu.id });
    }
    return c.json({ ok: true });
  });

  /** ---------- Orders ---------- */
  app.get('/api/orders', async c =>
    c.json(await store.list('orders', { shop_id: c.get('shop').id }, { order: '-created_at', limit: 300 })),
  );
  app.post('/api/orders/:id/move', async c => {
    const b = await body(c);
    const r = await eng.moveOrder(c.get('shop').id, c.req.param('id'), str(b.status), str(b.note, 300));
    return 'error' in r ? fail(c, r.error!, 409, { product: r.product }) : c.json(r);
  });

  /** ---------- Products ---------- */
  const MIME_OK = new Set(['image/jpeg', 'image/png', 'image/webp']);
  app.post('/api/media', async c => {
    const b = await body(c);
    const mime = String(b.mime ?? '');
    const data = String(b.data ?? '').replace(/^data:[^;]+;base64,/, '');
    if (!MIME_OK.has(mime) || !data || data.length > 2_000_000) return fail(c, 'media');
    const id = uid();
    await store.insert('media', { id, shop_id: c.get('shop').id, mime, data, created_at: now() });
    return c.json({ id, url: '/api/media/' + id });
  });
  const product = (b: Row) => {
    const price = int(b.price);
    if (!str(b.name) || !price) return null;
    const rawImgs = Array.isArray(b.images) ? b.images : [];
    const images = rawImgs
      .map((u: any) => String(u ?? '').trim())
      .filter(u => u.startsWith('/api/media/') || /^https:\/\//.test(u))
      .slice(0, 8);
    return {
      name: str(b.name, 120),
      descr: str(b.descr, 1500),
      price,
      compare_at: int(b.compare_at) || null,
      stock: int(b.stock),
      aliases: list(b.aliases),
      variants: list(b.variants),
      images,
      active: b.active !== false,
    };
  };
  app.get('/api/products', async c =>
    c.json(await store.list('products', { shop_id: c.get('shop').id }, { order: '-created_at' })),
  );
  app.post('/api/products', async c => {
    const b = await body(c),
      rows = (Array.isArray(b.rows) ? b.rows.slice(0, 300) : [b]).map(product);
    const good = rows.filter(x => x !== null);
    if (!good.length) return fail(c, 'product');
    let n = 0;
    for (const p of good)
      await store.insert('products', { id: uid(), shop_id: c.get('shop').id, ...p, created_at: now() + n++ });
    return c.json({ added: good.length, skipped: rows.length - good.length });
  });
  app.put('/api/products/:id', async c => {
    const p = product(await body(c));
    if (!p) return fail(c, 'product');
    return (await store.update('products', { id: c.req.param('id'), shop_id: c.get('shop').id }, p)).length
      ? c.json({ ok: true })
      : fail(c, 'missing', 404);
  });
  app.delete('/api/products/:id', async c => {
    await store.del('products', { id: c.req.param('id'), shop_id: c.get('shop').id });
    return c.json({ ok: true });
  });

  /** ---------- What the AI has learned, comments, follow-ups ---------- */
  app.get('/api/questions', async c =>
    c.json(
      await store.list('questions', { shop_id: c.get('shop').id }, { order: '-created_at', limit: 300 }),
    ),
  );
  app.post('/api/questions', async c => {
    const b = await body(c),
      question = str(b.question),
      answer = str(b.answer, 1000);
    if (!question || !answer) return fail(c, 'missing');
    await store.insert('questions', {
      id: uid(),
      shop_id: c.get('shop').id,
      question,
      answer,
      created_at: now(),
    });
    return c.json({ ok: true });
  });
  app.post('/api/questions/:id/answer', async c => {
    const a = str((await body(c)).answer, 1000);
    if (!a) return fail(c, 'missing');
    const r = await eng.answerQuestion(c.get('shop').id, c.req.param('id'), a);
    return 'error' in r ? fail(c, 'missing', 404) : c.json(r);
  });
  app.delete('/api/questions/:id', async c => {
    await store.del('questions', { id: c.req.param('id'), shop_id: c.get('shop').id });
    return c.json({ ok: true });
  });
  app.get('/api/rules', async c =>
    c.json(await store.list('comment_rules', { shop_id: c.get('shop').id }, { order: '-created_at' })),
  );
  app.post('/api/rules', async c => {
    const b = await body(c),
      keyword = str(b.keyword, 200),
      reply = str(b.reply, 480);
    if (!keyword || !reply) return fail(c, 'missing');
    await store.insert('comment_rules', {
      id: uid(),
      shop_id: c.get('shop').id,
      keyword,
      reply,
      created_at: now(),
    });
    return c.json({ ok: true });
  });
  app.patch('/api/rules/:id', async c => {
    await store.update(
      'comment_rules',
      { id: c.req.param('id'), shop_id: c.get('shop').id },
      { active: (await body(c)).active === true },
    );
    return c.json({ ok: true });
  });
  app.delete('/api/rules/:id', async c => {
    await store.del('comment_rules', { id: c.req.param('id'), shop_id: c.get('shop').id });
    return c.json({ ok: true });
  });
  app.post('/api/followups/:id', async c => {
    const b = await body(c),
      s = c.get('shop').id,
      id = c.req.param('id');
    if (b.send) {
      const r = await eng.sendFollowup(s, id, str(b.text, 900));
      return r.ok ? c.json(r) : fail(c, r.error!, 409);
    }
    await store.update('followups', { id, shop_id: s, status: 'pending' }, { status: 'dismissed' });
    return c.json({ ok: true });
  });

  /** ---------- Insights ---------- */
  app.get('/api/insights', async c => {
    const s = c.get('shop').id,
      days = c.req.query('days') === '7' ? 7 : 30,
      from = now() - days * DAY;
    const [orders, before, convs, msgs, qs] = await Promise.all([
      store.list('orders', { shop_id: s, created_at: { gte: from } }),
      store.list('orders', { shop_id: s, created_at: { gte: from - days * DAY, lt: from } }),
      store.list('conversations', { shop_id: s, last_in_at: { gte: from } }),
      store.list('messages', { shop_id: s, created_at: { gte: from } }, { limit: 50000 }),
      store.list('questions', { shop_id: s, created_at: { gte: from } }),
    ]);
    const real = convs.filter(x => x.channel !== 'test'),
      ids = new Set(convs.filter(x => x.channel === 'test').map(x => x.id));
    const won = (l: Row[]) =>
      l.filter(o => ['accepted', 'shipped', 'delivered'].includes(o.status) && !ids.has(o.conversation_id));
    const sum = (l: Row[]) => l.reduce((a, o) => a + o.total, 0);
    const key = (t: number) => new Date(t + 3 * 36e5).toISOString().slice(0, 10);
    const series = Array.from({ length: days }, (_, i) => {
      const d = key(from + (i + 1) * DAY);
      return { d, revenue: sum(won(orders).filter(o => key(o.created_at) === d)) };
    });
    const prod = new Map<string, Row>(),
      gov = new Map<string, number>();
    for (const o of won(orders)) {
      gov.set(o.governorate, (gov.get(o.governorate) ?? 0) + 1);
      for (const i of o.items) {
        const x = prod.get(i.product_id) ?? { name: i.name, qty: 0, revenue: 0 };
        x.qty += i.qty;
        x.revenue += i.qty * i.price;
        prod.set(i.product_id, x);
      }
    }
    const m = msgs.filter(x => !ids.has(x.conversation_id)),
      hours = Array(24).fill(0);
    m.filter(x => x.sender === 'customer').forEach(
      x => hours[new Date(x.created_at + 3 * 36e5).getUTCHours()]++,
    );
    const ordered = new Set(orders.map(o => o.conversation_id));
    return c.json({
      revenue: sum(won(orders)),
      revenue_before: sum(won(before)),
      orders: won(orders).length,
      orders_before: won(before).length,
      funnel: {
        chats: real.length,
        interested: real.filter(x => x.interest >= 55 || ordered.has(x.id)).length,
        ordered: real.filter(x => ordered.has(x.id)).length,
        accepted: new Set(won(orders).map(o => o.conversation_id)).size,
      },
      ai_share: m.some(x => x.sender !== 'customer')
        ? Math.round(
            (100 * m.filter(x => x.sender === 'ai').length) / m.filter(x => x.sender !== 'customer').length,
          )
        : null,
      unknown: qs.length,
      series,
      hours,
      products: [...prod.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 6),
      govs: [...gov].sort((a, b) => b[1] - a[1]).slice(0, 6),
    });
  });

  /** ---------- Team ---------- */
  app.get('/api/team', async c => {
    const ms = await store.list('members', { shop_id: c.get('shop').id }, { order: 'created_at' });
    const us = await store.list('users', { id: ms.map(m => m.user_id) });
    return c.json(
      ms.map(m => {
        const u = us.find(x => x.id === m.user_id);
        return { id: m.id, role: m.role, name: u?.name, email: u?.email, me: u?.id === c.get('user').id };
      }),
    );
  });
  app.post('/api/team/invite', owner, async c => {
    const t = randomToken();
    await store.insert('invites', {
      id: await sha256(t),
      shop_id: c.get('shop').id,
      role: 'staff',
      expires_at: now() + 3 * DAY,
    });
    return c.json({ url: `${env.baseUrl}/signup?invite=${t}` });
  });
  app.delete('/api/team/:id', owner, async c => {
    const m = await store.get('members', { id: c.req.param('id') ?? '', shop_id: c.get('shop').id });
    if (!m || m.role === 'owner') return fail(c, 'missing', 404);
    await store.del('members', { id: m.id });
    await store.del('sessions', { user_id: m.user_id });
    return c.json({ ok: true });
  });

  /** ---------- Connecting Instagram ---------- */
  app.get('/api/instagram/connect', owner, async c => {
    if (!ig) return c.redirect('/app/settings?ig=not_configured');
    return c.redirect(
      ig.loginUrl(
        await signState(env.secret, { shop: c.get('shop').id, user: c.get('user').id, exp: now() + 6e5 }),
      ),
    );
  });
  app.get('/api/instagram/callback', owner, async c => {
    const q = c.req.query(),
      back = (r: string) => c.redirect('/app/settings?ig=' + r);
    if (!ig || q.error || !q.code) return back('denied');
    const st = await readState(env.secret, q.state ?? '', now()).catch(() => null);
    if (!st || st.user !== c.get('user').id || st.shop !== c.get('shop').id) return back('expired');
    try {
      const a = await ig.connect(q.code),
        s = c.get('shop').id;
      const taken = await store.get('channels', { ig_id: a.igId });
      if (taken && taken.shop_id !== s) return back('taken');
      await store.del('channels', { shop_id: s });
      await store.insert('channels', {
        id: uid(),
        shop_id: s,
        ig_id: a.igId,
        scoped_id: a.scopedId,
        username: a.username,
        token_enc: await seal(env.secret, a.token),
        token_expires_at: a.expiresAt,
        created_at: now(),
      });
      return back('ok');
    } catch (e: any) {
      console.error('connect', e.message);
      return back('failed');
    }
  });
  app.delete('/api/instagram', owner, async c => {
    await store.del('channels', { shop_id: c.get('shop').id });
    return c.json({ ok: true });
  });

  app.all('/api/*', c => fail(c, 'missing', 404));
  return Object.assign(app, { engine: eng });
}
