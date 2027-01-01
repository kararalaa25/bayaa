import { buildSystem, coerce, priceOrder, review } from './agent.js';
import { open, seal } from './crypto.js';
import { splitText, type Instagram } from './instagram.js';
import { normWaPhones, type WhatsApp } from './whatsapp.js';
import { uid, type Store } from './store.js';
import { PLANS, planOver, type Brain, type Decision, type Notice, type Plan, type Row } from './types.js';

export interface Env {
  store: Store;
  brain: Brain;
  secret: string;
  baseUrl?: string;
  ig?: Instagram;
  wa?: WhatsApp;
  waitMs?: number;
  now?: () => number;
  notify?: (shopId: string, n: Notice) => Promise<void>;
}
const DAY = 864e5,
  WINDOW = DAY;
export const period = (t: number) => new Date(t + 3 * 36e5).toISOString().slice(0, 7); // Baghdad month
/** The trial has one allowance, so a new month inside it does not refill it. */
export const usagePeriod = (shop: Row, t: number) => (shop.plan === 'trial' ? 'trial' : period(t));
const DAILY_REPLIES = 60;
const CHECKING = 'لحظة، أتأكد لك من الفريق وأرد عليك 🌷';

export function engine(env: Env) {
  const { store, brain } = env;
  const now = env.now ?? Date.now;

  /** Tells the owner's phone. Never lets a failed notification stop the work. */
  const tell = async (shopId: string, conv: Row, n: Notice) => {
    if (conv.channel !== 'test') await env.notify?.(shopId, n).catch(e => console.error('notify', e.message));
  };
  const newest = async (id: string) =>
    (
      await store.list(
        'messages',
        { conversation_id: id, sender: 'customer' },
        { order: '-created_at', limit: 1 },
      )
    )[0];

  async function conversation(shopId: string, igId: string, channel: string, profile: Row = {}) {
    let customer = await store.get('customers', { shop_id: shopId, ig_id: igId });
    customer ??=
      (await store.insert('customers', {
        id: uid(),
        shop_id: shopId,
        ig_id: igId,
        username: profile.username ?? null,
        name: null,
        created_at: now(),
      })) ?? (await store.get('customers', { shop_id: shopId, ig_id: igId }));
    const w = { shop_id: shopId, customer_id: customer!.id };
    const conv =
      (await store.get('conversations', w)) ??
      (await store.insert('conversations', { id: uid(), ...w, channel, created_at: now() })) ??
      (await store.get('conversations', w));
    return { customer: customer!, conv: conv! };
  }

  /** Records first, then sends, so Instagram's echo of our own message is recognised. */
  async function deliver(
    conv: Row,
    text: string,
    sender: 'ai' | 'owner',
    card?: {
      title: string;
      subtitle: string;
      buttons?: { type: 'postback' | 'web_url'; title: string; payload?: string; url?: string }[];
    },
  ): Promise<{ ok: boolean; error?: string }> {
    const age = now() - conv.last_in_at;
    const isIg = conv.channel === 'instagram';
    const isWa = conv.channel === 'whatsapp';
    const live = isIg || isWa;
    if (live && age > WINDOW && (sender === 'ai' || age > 7 * DAY)) return { ok: false, error: 'window' };
    const ch = isIg ? await store.get('channels', { shop_id: conv.shop_id }) : null;
    const waCh = isWa ? await store.get('wa_channels', { shop_id: conv.shop_id }) : null;
    if (isIg && (!ch || !env.ig)) return { ok: false, error: 'disconnected' };
    if (isWa && (!waCh || !env.wa)) return { ok: false, error: 'disconnected' };
    const customer = live ? await store.get('customers', { id: conv.customer_id }) : null;
    const bubbles = text
      .split(/\r?\n\s*-{3,}\s*\r?\n/)
      .map(s => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    const parts = card
      ? [text]
      : (bubbles.length ? bubbles : [text]).flatMap(b => (live ? splitText(b) : [b]));
    for (const part of parts) {
      const id = uid();
      await store.insert('messages', {
        id,
        shop_id: conv.shop_id,
        conversation_id: conv.id,
        sender,
        text: part,
        status: live ? 'sending' : 'ok',
        created_at: now(),
      });
      if (isIg) {
        try {
          const token = await open(env.secret, ch!.token_enc);
          let r: Row;
          if (card) {
            try {
              r = await env.ig!.sendCard(token, ch!.ig_id, customer!.ig_id, card, age > WINDOW);
            } catch {
              r = await env.ig!.send(token, ch!.ig_id, customer!.ig_id, part, age > WINDOW);
            }
          } else {
            r = await env.ig!.send(token, ch!.ig_id, customer!.ig_id, part, age > WINDOW);
          }
          await store.update('messages', { id }, { status: 'ok', mid: r.message_id ?? null });
        } catch (e: any) {
          await store.update('messages', { id }, { status: 'failed' });
          if (e.code === 190) await store.update('channels', { id: ch!.id }, { status: 'expired' });
          console.error('send failed', e.message);
          return { ok: false, error: 'send' };
        }
      } else if (isWa) {
        try {
          const ok = await env.wa!.sendText(customer!.ig_id, part, {
            phoneId: waCh!.phone_id,
            token: await open(env.secret, waCh!.token_enc),
          });
          await store.update('messages', { id }, { status: ok ? 'ok' : 'failed' });
          if (!ok) return { ok: false, error: 'send' };
        } catch (e: any) {
          await store.update('messages', { id }, { status: 'failed' });
          console.error('whatsapp send failed', e.message);
          return { ok: false, error: 'send' };
        }
      }
    }
    await store.update(
      'conversations',
      { id: conv.id },
      { last_at: now(), last_text: (parts.at(-1) ?? text).slice(0, 140), last_by: sender },
    );
    return { ok: true };
  }

  async function deliverImages(conv: Row, urls: string[], sender: 'ai' | 'owner') {
    const clean = urls.filter(Boolean).slice(0, 6);
    if (!clean.length) return;
    const isIg = conv.channel === 'instagram';
    const age = now() - conv.last_in_at;
    if (isIg && age > WINDOW && (sender === 'ai' || age > 7 * DAY)) return;
    const ch = isIg ? await store.get('channels', { shop_id: conv.shop_id }) : null;
    if (isIg && (!ch || !env.ig)) return;
    const customer = isIg ? await store.get('customers', { id: conv.customer_id }) : null;
    const token = isIg ? await open(env.secret, ch!.token_enc) : '';
    const base = (env.baseUrl ?? '').replace(/\/$/, '');
    for (const raw of clean) {
      const full = raw.startsWith('/') ? (base ? base + raw : '') : raw;
      const id = uid();
      await store.insert('messages', {
        id,
        shop_id: conv.shop_id,
        conversation_id: conv.id,
        sender,
        text: '',
        image: raw,
        status: isIg ? 'sending' : 'ok',
        created_at: now(),
      });
      if (isIg && full) {
        try {
          const r = await env.ig!.sendImage(token, ch!.ig_id, customer!.ig_id, full, age > WINDOW);
          await store.update('messages', { id }, { status: 'ok', mid: r.message_id ?? null });
        } catch (e: any) {
          await store.update('messages', { id }, { status: 'failed' });
          console.error('send image failed', e.message);
        }
      }
    }
  }

  /** One customer counts once a month, however long the chat. */
  async function countCustomer(shop: Row, conv: Row) {
    const p = usagePeriod(shop, now());
    if (conv.channel === 'test' || conv.counted_period === p) return true;
    if (shop.usage_period !== p)
      await store.update(
        'shops',
        { id: shop.id, usage_period: shop.usage_period },
        { usage: 0, usage_period: p },
      );
    if (!(await store.add('shops', shop.id, 'usage', 1, { max: PLANS[shop.plan as Plan].customers })))
      return false;
    const mine = await store.update(
      'conversations',
      { id: conv.id, counted_period: conv.counted_period },
      { counted_period: p },
    );
    if (!mine.length) await store.add('shops', shop.id, 'usage', -1);
    return true;
  }

  async function inbound(
    shopId: string,
    conv: Row,
    m: { mid?: string; text: string; image?: string | null; at?: number },
  ) {
    // Events can arrive out of order, so trust the time the customer sent it.
    const t = now(),
      id = uid(),
      at = m.at && m.at <= t && m.at > t - DAY ? m.at : t;
    const saved = await store.insert('messages', {
      id,
      shop_id: shopId,
      conversation_id: conv.id,
      mid: m.mid ?? null,
      sender: 'customer',
      text: m.text.slice(0, 4000),
      image: m.image ?? null,
      created_at: at,
    });
    if (!saved) return; // Instagram re-delivered it
    await store.update(
      'conversations',
      { id: conv.id },
      {
        last_in_at: t,
        last_at: t,
        last_text: (m.text || '📷').slice(0, 140),
        last_by: 'customer',
        unread: true,
      },
    );
    // People send three short messages in a row: wait, and let only the last one trigger an answer.
    if (env.waitMs) await new Promise(r => setTimeout(r, env.waitMs));
    if ((await newest(conv.id))?.id === id) await answer(shopId, conv.id);
  }

  /** Answers the newest message exactly once, however many events or retries arrive together. */
  async function answer(shopId: string, convId: string) {
    for (let round = 0; round < 4; round++) {
      const last = await newest(convId);
      if (!last) return;
      const [mine] = await store.update(
        'conversations',
        { id: convId, busy_until: { lt: now() } },
        { busy_until: now() + 90_000 },
      );
      if (!mine) return; // someone else is on it, and will look again when done
      let failed = false;
      try {
        if (mine.answered_id !== last.id) await think(shopId, convId, last.id);
      } catch (e: any) {
        failed = true;
        console.error('AI failed', e.message);
        await store.update(
          'conversations',
          { id: convId },
          { need: 'error', unread: true, retries: mine.retries + 1 },
        );
        if (mine.retries >= 2)
          await tell(shopId, mine, {
            title: 'محادثة تحتاجك',
            body: last.text.slice(0, 120),
            url: '/app/inbox/' + convId,
            tag: convId,
          });
      }
      await store.update('conversations', { id: convId }, { busy_until: 0 });
      if (failed || (await newest(convId))?.id === last.id) return;
    }
  }

  async function think(shopId: string, convId: string, triggerId: string) {
    const [shop, conv] = await Promise.all([
      store.get('shops', { id: shopId }),
      store.get('conversations', { id: convId }),
    ]);
    const stop = (patch: Row) =>
      store.update('conversations', { id: convId }, { answered_id: triggerId, ...patch });
    if (!shop || !conv?.ai_on || (!shop.ai_on && !conv.force_ai)) return void (await stop({}));
    if (planOver(shop, now())) return void (await stop({ need: 'trial' }));
    const [products, qs, customer, orders, recent, today] = await Promise.all([
      store.list('products', { shop_id: shopId, active: true }, { order: 'created_at', limit: 400 }),
      store.list('questions', { shop_id: shopId }, { order: '-created_at', limit: 200 }),
      store.get('customers', { id: conv.customer_id }),
      store.list('orders', { conversation_id: convId }, { order: '-created_at', limit: 3 }),
      store.list('messages', { conversation_id: convId }, { order: '-created_at', limit: 24 }),
      store.list(
        'messages',
        { conversation_id: convId, sender: 'ai', created_at: { gte: now() - DAY } },
        { limit: DAILY_REPLIES },
      ),
    ]);
    if (today.length >= DAILY_REPLIES) return void (await stop({ ai_on: false, need: 'handoff' }));
    if (!(await countCustomer(shop, conv))) return void (await stop({ need: 'quota' }));

    const faqs = qs.filter(q => q.answer);
    const history = recent
      .reverse()
      .filter(m => m.status !== 'failed')
      .map(m => ({
        role: m.sender === 'customer' ? ('user' as const) : ('assistant' as const),
        text: m.text,
        image: m.sender === 'customer' ? (m.image ?? undefined) : undefined,
      }));
    const input = {
      system: buildSystem(shop, products, faqs, customer!, orders, conv.draft),
      history,
      ctx: { products, info: shop.info, draft: conv.draft, faqs, customer, orders },
    };

    let d: Decision = coerce(await brain(input));
    let issues = review(d, products, shop.info, faqs, orders);
    if (issues.length) {
      d = coerce(await brain({ ...input, note: issues.join(' ') }));
      issues = review(d, products, shop.info, faqs, orders);
    }
    if (issues.length) {
      // Two bad drafts: send nothing risky, bring in the owner.
      console.warn('held reply:', issues.join(' '));
      d = {
        ...d,
        reply: CHECKING,
        unanswered: history.at(-1)?.text || null,
        order: d.order && { ...d.order, confirmed: false },
      };
    }

    // The owner may have stepped in, or the customer written again, while the AI was thinking.
    const fresh = await store.get('conversations', { id: convId });
    if (!fresh?.ai_on) return;
    if ((await newest(convId))?.id !== triggerId) return; // answer() goes round again

    const patch: Row = {
      interest: d.interest,
      interest_reason: d.interest_reason,
      draft: d.order,
      need: null,
      unread: false,
      answered_id: triggerId,
      retries: 0,
    };
    if (d.order) {
      const r = priceOrder(d.order, products, shop.info);
      const known: Row = {};
      if (d.order.name) known.name = d.order.name;
      if (r.phone) known.phone = r.phone;
      if (d.order.governorate && r.fee !== undefined) known.governorate = d.order.governorate;
      if (d.order.address) known.address = d.order.address;
      if (Object.keys(known).length) await store.update('customers', { id: customer!.id }, known);
      if (d.order.confirmed && !r.problems.length) {
        await placeOrder(shop, conv, d.order, r);
        patch.draft = null;
      }
    }
    if (d.unanswered) {
      patch.need = 'question';
      const open = qs.some(q => !q.answer && q.conversation_id === convId && q.question === d.unanswered);
      if (!open)
        await store.insert('questions', {
          id: uid(),
          shop_id: shopId,
          conversation_id: convId,
          question: d.unanswered,
          created_at: now(),
        });
    }
    if (d.handoff) {
      patch.need = 'handoff';
      patch.ai_on = false;
    }
    if (patch.need) patch.unread = true;
    await store.update('conversations', { id: convId }, patch);
    if ((d.handoff || d.unanswered) && conv.channel !== 'test' && env.wa) {
      const phones = normWaPhones(shop.owner_phone);
      if (phones.length) {
        const waCh = await store.get('wa_channels', { shop_id: shop.id });
        const creds = waCh
          ? { phoneId: waCh.phone_id, token: await open(env.secret, waCh.token_enc) }
          : undefined;
        const who = customer?.name || (customer?.username ? '@' + customer.username : 'زبون');
        const status = d.handoff ? 'يحتاج رد الفريق' : 'سؤال بدون جواب';
        const details = `${who}: ${d.unanswered || history.at(-1)?.text || ''}`.trim();
        const orderRef = orders[0]?.num ? String(orders[0].num) : 'محادثة';
        await Promise.allSettled(
          phones.map(async p => {
            const key = `alert:${triggerId}:${p}`;
            const row = await store.insert('wa_deliveries', {
              id: uid(),
              shop_id: shop.id,
              idempotency_key: key,
              template: 'bayaa_complaint_update',
              recipient: p,
              status: 'queued',
              created_at: now(),
              updated_at: now(),
            });
            if (!row) return; // idempotent: already sent for this message
            const res = await env.wa!.sendComplaintUpdate(p, { orderRef, status, details }, creds);
            await store.update(
              'wa_deliveries',
              { id: row.id },
              {
                wamid: res.wamid ?? null,
                template: res.template ?? row.template,
                status: res.ok ? 'sent' : 'failed',
                error: res.error ?? null,
                updated_at: now(),
              },
            );
          }),
        );
      }
    }
    const sent = await deliver(fresh, d.reply, 'ai');
    if (sent.error === 'send') {
      await store.update('conversations', { id: convId }, { answered_id: '' });
      throw new Error('Instagram did not take the reply');
    }
    if (d.send_images?.length) {
      const imgs = [
        ...new Set(d.send_images.flatMap(pid => products.find(p => p.id === pid)?.images ?? [])),
      ] as string[];
      if (imgs.length) await deliverImages(fresh, imgs, 'ai');
    }
    if (!sent.ok) await store.update('conversations', { id: convId }, { need: 'error', unread: true });
    if (patch.need)
      await tell(shopId, conv, {
        title: patch.need === 'question' ? 'سؤال يحتاج جوابك' : 'زبون يريد يحچي وياك',
        body: (d.unanswered ?? history.at(-1)?.text ?? '').slice(0, 120),
        url: patch.need === 'question' ? '/app' : '/app/inbox/' + convId,
        tag: convId,
      });
  }

  async function placeOrder(
    shop: Row,
    conv: Row,
    o: NonNullable<Decision['order']>,
    r: ReturnType<typeof priceOrder>,
  ) {
    const body = {
      name: o.name!,
      phone: r.phone!,
      governorate: o.governorate!,
      address: o.address!,
      items: r.items,
      subtotal: r.subtotal,
      delivery: r.fee!,
      total: r.total!,
    };
    const key = (items: Row[]) =>
      items
        .map(i => `${i.product_id}/${i.variant}`)
        .sort()
        .join();
    const same = (await store.list('orders', { conversation_id: conv.id, status: 'new' })).find(
      x => key(x.items) === key(r.items),
    );
    if (same) return (await store.update('orders', { id: same.id, status: 'new' }, body))[0];
    const num = (await store.add('shops', shop.id, 'order_seq', 1))!.order_seq;
    const order = await store.insert('orders', {
      id: uid(),
      shop_id: shop.id,
      num,
      conversation_id: conv.id,
      customer_id: conv.customer_id,
      ...body,
      created_at: now(),
    });
    await tell(shop.id, conv, {
      title: `طلب جديد #${num}`,
      body: `${body.items.map(i => i.name).join('، ')} · ${body.total.toLocaleString('en-US')} د.ع · ${body.governorate}`,
      url: '/app',
      tag: 'order-' + num,
    });
    if (order && conv.channel !== 'test' && env.wa) {
      const phones = normWaPhones(shop.owner_phone);
      if (phones.length) {
        const waCh = await store.get('wa_channels', { shop_id: shop.id });
        const creds = waCh
          ? { phoneId: waCh.phone_id, token: await open(env.secret, waCh.token_enc) }
          : undefined;
        await Promise.allSettled(
          phones.map(async p => {
            const key = `order:${order.id}:${p}`;
            const row = await store.insert('wa_deliveries', {
              id: uid(),
              shop_id: shop.id,
              idempotency_key: key,
              template: 'bayaa_new_order',
              recipient: p,
              status: 'queued',
              created_at: now(),
              updated_at: now(),
            });
            if (!row) return; // idempotent: already sent for this order
            const res = await env.wa!.sendOrder(p, order, creds);
            await store.update(
              'wa_deliveries',
              { id: row.id },
              {
                wamid: res.wamid ?? null,
                template: res.template ?? row.template,
                status: res.ok ? 'sent' : 'failed',
                error: res.error ?? null,
                updated_at: now(),
              },
            );
          }),
        );
      }
    }
    return order;
  }

  const orderNote: Record<string, (o: Row, reason: string) => string> = {
    accepted: o =>
      `تم تأكيد طلبك رقم ${o.num} 🌷 المجموع ${o.total.toLocaleString('en-US')} دينار مع التوصيل، ونتواصل وياك على ${o.phone}.`,
    shipped: o =>
      `تم شحن طلبك رقم ${o.num} 🚚 المجموع ${o.total.toLocaleString('en-US')} دينار مع التوصيل، المندوب يتواصل وياك قريباً.`,
    rejected: (o, why) => `نعتذر منك، ما نكدر نكمل طلبك رقم ${o.num}${why ? `: ${why}` : ' حالياً'}.`,
  };
  const orderCard: Record<
    string,
    (o: Row) => {
      title: string;
      subtitle: string;
      buttons: { type: 'postback'; title: string; payload: string }[];
    }
  > = {
    accepted: o => ({
      title: `تم تثبيت الطلب • رقم ${o.num}`,
      subtitle: `${(o.items ?? []).map((i: Row) => i.name).join('، ') || 'طلبك'} • ${o.total.toLocaleString('en-US')} د.ع`,
      buttons: [{ type: 'postback', title: 'عرض الطلب', payload: `ORDER:${o.id}` }],
    }),
    shipped: o => ({
      title: `تم شحن الطلب • رقم ${o.num}`,
      subtitle: `${o.total.toLocaleString('en-US')} د.ع • ${o.gov || o.address || 'بالطريق إلك'}`,
      buttons: [{ type: 'postback', title: 'عرض الطلب', payload: `ORDER:${o.id}` }],
    }),
  };
  const FROM: Record<string, string[]> = {
    accepted: ['new'],
    rejected: ['new'],
    shipped: ['accepted'],
    delivered: ['accepted', 'shipped'],
    returned: ['accepted', 'shipped', 'delivered'],
  };

  /** Moves an order on, keeping stock right even if two people press the button together. */
  async function moveOrder(shopId: string, id: string, status: string, note = '') {
    if (!FROM[status]) return { error: 'status' };
    const before = await store.get('orders', { id, shop_id: shopId });
    if (!before || !FROM[status].includes(before.status)) return { error: 'status' };
    const [o] = await store.update(
      'orders',
      { id, shop_id: shopId, status: before.status },
      { status, decided_at: now(), ...(note ? { note } : {}) },
    );
    if (!o) return { error: 'status' };
    if (status === 'accepted') {
      const taken: Row[] = [];
      for (const i of o.items) {
        const p = await store.get('products', { id: i.product_id });
        if (!p || p.stock === null) continue;
        if (await store.add('products', p.id, 'stock', -i.qty, { min: 0 })) {
          taken.push(i);
          continue;
        }
        for (const x of taken) await store.add('products', x.product_id, 'stock', x.qty);
        await store.update('orders', { id }, { status: 'new', decided_at: null });
        return { error: 'stock', product: i.name };
      }
    }
    if (status === 'returned')
      for (const i of o.items) await store.add('products', i.product_id, 'stock', i.qty);
    let told = true;
    if (orderNote[status] && o.conversation_id) {
      const conv = await store.get('conversations', { id: o.conversation_id });
      told = !!conv && (await deliver(conv, orderNote[status](o, note), 'owner', orderCard[status]?.(o))).ok;
    }
    return { order: o, told };
  }

  async function answerQuestion(shopId: string, id: string, answer: string) {
    const q = await store.get('questions', { id, shop_id: shopId });
    if (!q) return { error: 'missing' };
    const first = !q.answer;
    await store.update('questions', { id }, { answer });
    const conv =
      first && q.conversation_id ? await store.get('conversations', { id: q.conversation_id }) : null;
    let told = false;
    if (conv) {
      told = (await deliver(conv, answer, 'owner')).ok;
      const left = await store.list('questions', { conversation_id: conv.id, answer: null });
      if (!left.length && conv.need === 'question')
        await store.update('conversations', { id: conv.id }, { need: null, unread: false });
    }
    return { told, first };
  }

  /** ---------- Instagram events ---------- */
  async function webhook(body: Row) {
    for (const entry of body.entry ?? []) {
      const ch = await store.get('channels', { ig_id: String(entry.id) });
      if (!ch) continue;
      for (const ev of entry.messaging ?? [])
        await onMessage(ch, ev).catch(e => console.error('message event', e));
      for (const c of entry.changes ?? [])
        if (c.field === 'comments')
          await onComment(ch, c.value).catch(e => console.error('comment event', e));
    }
  }
  async function onMessage(ch: Row, ev: Row) {
    const msg = ev.message ?? (ev.postback && { mid: ev.postback.mid, text: ev.postback.title });
    if (!msg?.mid) return;
    if (msg.is_deleted)
      return void (await store.update(
        'messages',
        { mid: msg.mid, shop_id: ch.shop_id },
        { text: '', image: null, status: 'deleted' },
      ));
    const echo = !!msg.is_echo;
    const other = String(echo ? ev.recipient.id : ev.sender.id);
    if (other === ch.ig_id) return;
    const known = await store.get('customers', { shop_id: ch.shop_id, ig_id: other });
    const profile = known || !env.ig ? {} : await env.ig.profile(await open(env.secret, ch.token_enc), other);
    const { conv } = await conversation(ch.shop_id, other, 'instagram', profile);
    const orderPayload = typeof ev.postback?.payload === 'string' ? ev.postback.payload : '';
    if (!echo && orderPayload.startsWith('ORDER:')) {
      const o = await store.get('orders', { id: orderPayload.slice(6), shop_id: ch.shop_id });
      if (o && o.conversation_id === conv.id) {
        const lines = [
          `تفاصيل الطلب رقم ${o.num}:`,
          ...(o.items ?? []).map(
            (i: Row) =>
              `• ${i.name}${i.qty > 1 ? ` × ${i.qty}` : ''} — ${(i.price * i.qty).toLocaleString('en-US')} د.ع`,
          ),
          o.delivery_fee ? `التوصيل: ${o.delivery_fee.toLocaleString('en-US')} د.ع` : '',
          `المجموع: ${o.total.toLocaleString('en-US')} د.ع`,
          o.address ? `العنوان: ${o.gov ? o.gov + '، ' : ''}${o.address}` : '',
          o.phone ? `الموبايل: ${o.phone}` : '',
        ].filter(Boolean);
        await deliver(conv, lines.join('\n'), 'owner');
        return;
      }
    }
    if (echo) {
      const recent = await store.list('messages', {
        conversation_id: conv.id,
        created_at: { gte: now() - 3e5 },
      });
      if (recent.some(m => m.mid === msg.mid || (m.sender !== 'customer' && m.text === msg.text))) return;
      // Record a manual reply from the Instagram app, keeping AI active unless it hands over.
      await store.insert('messages', {
        id: uid(),
        shop_id: ch.shop_id,
        conversation_id: conv.id,
        mid: msg.mid,
        sender: 'owner',
        text: msg.text ?? '',
        created_at: now(),
      });
      return void (await store.update(
        'conversations',
        { id: conv.id },
        {
          need: null,
          unread: false,
          last_at: now(),
          last_text: (msg.text ?? '📷').slice(0, 140),
          last_by: 'owner',
        },
      ));
    }
    const att = msg.attachments?.[0];
    const image =
      att && ['image', 'share', 'ig_post', 'story_mention'].includes(att.type)
        ? (att.payload?.url ?? null)
        : (msg.reply_to?.story?.url ?? null);
    const text = msg.text ?? (att && !image ? `(${att.type})` : '');
    if (att?.type === 'audio' || att?.type === 'video') {
      // cannot listen: bring in the owner rather than guess
      await store.insert('messages', {
        id: uid(),
        shop_id: ch.shop_id,
        conversation_id: conv.id,
        mid: msg.mid,
        sender: 'customer',
        text: att.type === 'audio' ? '🎤' : '🎬',
        created_at: now(),
      });
      return void (await store.update(
        'conversations',
        { id: conv.id },
        {
          need: 'media',
          unread: true,
          last_in_at: now(),
          last_at: now(),
          last_by: 'customer',
          last_text: att.type === 'audio' ? '🎤' : '🎬',
        },
      ));
    }
    await inbound(ch.shop_id, conv, { mid: msg.mid, text, image, at: Number(ev.timestamp) || undefined });
  }
  async function onComment(ch: Row, v: Row) {
    if (!v?.id || !v.text || String(v.from?.id) === ch.ig_id || !env.ig) return;
    const shop = await store.get('shops', { id: ch.shop_id });
    if (!shop || planOver(shop, now())) return;
    const rules = await store.list('comment_rules', { shop_id: ch.shop_id, active: true });
    const text = v.text.toLowerCase();
    const rule = rules.find(r =>
      r.keyword.split(/[،,]/).some((k: string) => k.trim() && text.includes(k.trim().toLowerCase())),
    );
    if (!(await store.insert('seen', { id: 'c:' + v.id, created_at: now() }))) return;
    if (rule) {
      await env.ig.privateReply(
        await open(env.secret, ch.token_enc),
        ch.ig_id,
        v.id,
        splitText(rule.reply)[0],
      );
      await store.add('comment_rules', rule.id, 'hits', 1);
      return;
    }
    if (!shop.ai_on) return;
    const [products, qs] = await Promise.all([
      store.list('products', { shop_id: ch.shop_id, active: true }),
      store.list('questions', { shop_id: ch.shop_id }),
    ]);
    const faqs = qs.filter(q => q.answer);
    const system =
      buildSystem(shop, products, faqs, {}, [], null) +
      '\n\nYou are replying PUBLICLY to an Instagram comment under a post. Be very short (1-2 sentences), friendly, and answer using only the shop info above. If the info is not available, set unanswered.';
    const raw = await brain({
      system,
      history: [{ role: 'user', text: String(v.text) }],
      ctx: { products, info: shop.info, draft: null, faqs, customer: {}, orders: [] },
    });
    const d = coerce(raw);
    if (!d?.reply || d.unanswered || d.handoff) return;
    const problems = review(d, products, shop.info, faqs, []);
    if (problems.length) return;
    await env.ig.replyComment(await open(env.secret, ch.token_enc), v.id, splitText(d.reply)[0]);
  }

  /** Picks up any message left without a reply by a crash, a timeout or a refused send. */
  async function recover() {
    const t = now();
    const waiting = (
      await store.list(
        'conversations',
        {
          last_by: 'customer',
          ai_on: true,
          channel: 'instagram',
          last_in_at: { gte: t - 20 * 36e5, lt: t - 12e4 },
        },
        { order: 'last_in_at', limit: 300 },
      )
    )
      .filter(c => c.retries < 3 && (!c.need || c.need === 'error'))
      .slice(0, 12);
    await Promise.all(
      waiting.map(c => answer(c.shop_id, c.id).catch(e => console.error('recover', e.message))),
    );
    return waiting.length;
  }

  /** On a schedule: draft follow-ups that still fit in the 24 hour window, renew tokens, tidy up. */
  async function cron() {
    const t = now();
    const recovered = await recover();
    const idle = await store.list(
      'conversations',
      {
        last_in_at: { gte: t - 22 * 36e5, lt: t - 3 * 36e5 },
        last_by: 'ai',
        ai_on: true,
        followed_up_at: null,
        interest: { gte: 55 },
      },
      { limit: 500 },
    );
    let drafted = 0;
    for (const c of idle) {
      const [shop, orders] = await Promise.all([
        store.get('shops', { id: c.shop_id }),
        store.list('orders', { conversation_id: c.id, created_at: { gte: t - 3 * DAY } }, { limit: 1 }),
      ]);
      if (!shop?.ai_on || planOver(shop, t) || orders.length || c.need) continue;
      if (
        !(await store.update('conversations', { id: c.id, followed_up_at: null }, { followed_up_at: t }))
          .length
      )
        continue;
      const p = c.draft?.items?.[0] && (await store.get('products', { id: c.draft.items[0].product_id }));
      if (p && p.stock === 0) continue;
      const text = p
        ? `هلا بيك 🌷 بعده ${p.name} متوفر. تحب أكمل لك الطلب؟`
        : 'هلا بيك 🌷 بعدك مهتم؟ إذا عندك أي سؤال آني موجود.';
      const f = await store.insert('followups', {
        id: uid(),
        shop_id: c.shop_id,
        conversation_id: c.id,
        text,
        created_at: t,
      });
      drafted++;
      if (shop.auto_followup) await sendFollowup(c.shop_id, f!.id);
    }
    if (env.ig)
      for (const ch of await store.list('channels', {
        token_expires_at: { lt: t + 20 * DAY },
        status: 'ok',
      })) {
        try {
          const r = await env.ig.refresh(await open(env.secret, ch.token_enc));
          await store.update(
            'channels',
            { id: ch.id },
            { token_enc: await seal(env.secret, r.token), token_expires_at: r.expiresAt },
          );
        } catch (e: any) {
          console.error('token refresh', e.message);
          if (ch.token_expires_at < t) await store.update('channels', { id: ch.id }, { status: 'expired' });
        }
      }
    await Promise.all([
      store.del('sessions', { expires_at: { lt: t } }),
      store.del('attempts', { reset_at: { lt: t } }),
      store.del('invites', { expires_at: { lt: t } }),
      store.del('seen', { created_at: { lt: t - 14 * DAY } }),
      store.del('resets', { expires_at: { lt: t } }),
    ]);
    return { drafted, recovered };
  }
  async function sendFollowup(shopId: string, id: string, text?: string) {
    const [f] = await store.update(
      'followups',
      { id, shop_id: shopId, status: 'pending' },
      { status: 'sent', ...(text ? { text } : {}) },
    );
    if (!f) return { ok: false, error: 'status' };
    const conv = await store.get('conversations', { id: f.conversation_id });
    const r = await deliver(conv!, f.text, 'ai');
    if (!r.ok) await store.update('followups', { id }, { status: 'failed' });
    return r;
  }

  /** Incoming WhatsApp customer message: feeds into the same AI sales engine. */
  async function waMessage(shopId: string, from: string, mid: string, text: string, profileName?: string) {
    const { customer, conv } = await conversation(shopId, from, 'whatsapp');
    if (profileName && !customer.name)
      await store.update('customers', { id: customer.id }, { name: profileName });
    const row = await store.insert('messages', {
      id: uid(),
      shop_id: shopId,
      conversation_id: conv.id,
      mid: mid ? `wa:${mid}` : null,
      sender: 'customer',
      text,
      created_at: now(),
    });
    if (!row) return;
    await store.update(
      'conversations',
      { id: conv.id },
      { last_in_at: now(), last_at: now(), last_text: text.slice(0, 140), last_by: 'customer', unread: true },
    );
    await answer(shopId, conv.id);
  }

  return {
    conversation,
    inbound,
    deliver,
    moveOrder,
    answerQuestion,
    webhook,
    waMessage,
    cron,
    sendFollowup,
  };
}
export type Engine = ReturnType<typeof engine>;
