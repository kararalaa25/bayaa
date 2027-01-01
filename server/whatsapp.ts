/** WhatsApp Cloud API helper: sends order alerts with Approve/Reject buttons. */
import { hmacHex, safeEqual } from './crypto.js';
import type { Row } from './types.js';

const G = 'https://graph.facebook.com',
  V = 'v27.0';

export interface WaConfig {
  token: string;
  phoneId: string;
  appSecret: string;
  verifyToken: string;
  /** Optional Meta-approved Utility template name so alerts deliver outside the 24h window. */
  orderTemplate?: string;
  /** Optional Meta-approved Utility template name for handoff / unanswered question alerts. */
  alertTemplate?: string;
  orderTemplateLang?: string;
  f?: typeof fetch;
}

/** Normalises an Iraqi or international phone number to digits only (e.g. 0770... -> 964770...). */
export function normWaPhone(raw: string): string | null {
  const d = raw.replace(/\D/g, '');
  if (/^07\d{9}$/.test(d)) return '964' + d.slice(1);
  if (/^7\d{9}$/.test(d)) return '964' + d;
  if (/^\d{10,15}$/.test(d)) return d;
  return null;
}

/** Splits a comma / newline separated list of WhatsApp numbers into unique normalised numbers. */
export function normWaPhones(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(/[,،;\n]+/)) {
    const p = normWaPhone(part);
    if (p && !out.includes(p)) out.push(p);
  }
  return out.slice(0, 5);
}

export function whatsapp(c: WaConfig) {
  const f = c.f ?? fetch;
  const sendWith = (phoneId: string, token: string, body: Row) =>
    f(`${G}/${V}/${phoneId}/messages`, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...body }),
    });
  const send = (body: Row) => sendWith(c.phoneId, c.token, body);

  return {
    verifyToken: c.verifyToken,
    async validSignature(raw: string, header: string | undefined) {
      return !!header && safeEqual(header, 'sha256=' + (await hmacHex(c.appSecret, raw)));
    },
    async sendOrder(to: string, order: Row, creds?: { phoneId: string; token: string }) {
      const phone = normWaPhone(to);
      if (!phone) return false;
      const items = (order.items as Row[]).map(i => `${i.name} ×${i.qty}`).join('، ');
      const total = `${Number(order.total).toLocaleString('en-US')} د.ع`;
      const addr = `${order.governorate} - ${order.address}`;
      const call = (payload: Row) => (creds ? sendWith(creds.phoneId, creds.token, payload) : send(payload));
      if (c.orderTemplate) {
        const tplPayload = {
          to: phone,
          type: 'template',
          template: {
            name: c.orderTemplate,
            language: { code: c.orderTemplateLang || 'ar' },
            components: [
              {
                type: 'body',
                parameters: [
                  { type: 'text', text: String(order.num) },
                  { type: 'text', text: `${order.name} (${order.phone})` },
                  { type: 'text', text: items.slice(0, 200) },
                  { type: 'text', text: addr.slice(0, 200) },
                  { type: 'text', text: total },
                ],
              },
              {
                type: 'button',
                sub_type: 'quick_reply',
                index: '0',
                parameters: [{ type: 'payload', payload: `accept:${order.id}` }],
              },
              {
                type: 'button',
                sub_type: 'quick_reply',
                index: '1',
                parameters: [{ type: 'payload', payload: `reject:${order.id}` }],
              },
            ],
          },
        };
        const r = await call(tplPayload);
        if (r.ok) return true;
        console.error('whatsapp template order failed:', r.status, (await r.text()).slice(0, 200));
      }
      const text =
        `طلب جديد #${order.num}\n` +
        `الزبون: ${order.name} (${order.phone})\n` +
        `المنتجات: ${items}\n` +
        `العنوان: ${addr}\n` +
        `المجموع: ${total}`;
      const payload = {
        to: phone,
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: text.slice(0, 1024) },
          action: {
            buttons: [
              { type: 'reply', reply: { id: `accept:${order.id}`, title: 'موافق' } },
              { type: 'reply', reply: { id: `reject:${order.id}`, title: 'رفض' } },
            ],
          },
        },
      };
      const r = await call(payload);
      if (!r.ok) console.error('whatsapp order failed:', r.status, (await r.text()).slice(0, 200));
      return r.ok;
    },
    async sendAlert(to: string, title: string, body: string, creds?: { phoneId: string; token: string }) {
      const phone = normWaPhone(to);
      if (!phone) return false;
      const call = (payload: Row) => (creds ? sendWith(creds.phoneId, creds.token, payload) : send(payload));
      if (c.alertTemplate) {
        const r = await call({
          to: phone,
          type: 'template',
          template: {
            name: c.alertTemplate,
            language: { code: c.orderTemplateLang || 'ar' },
            components: [
              {
                type: 'body',
                parameters: [
                  { type: 'text', text: title.slice(0, 200) },
                  { type: 'text', text: body.slice(0, 400) },
                ],
              },
            ],
          },
        });
        if (r.ok) return true;
        console.error('whatsapp template alert failed:', r.status, (await r.text()).slice(0, 200));
      }
      const r = await call({
        to: phone,
        type: 'text',
        text: { body: `${title}\n${body}`.slice(0, 4096) },
      });
      return r.ok;
    },
    async sendText(to: string, text: string, creds?: { phoneId: string; token: string }) {
      const phone = normWaPhone(to);
      if (!phone) return false;
      const payload = { to: phone, type: 'text', text: { body: text.slice(0, 4096) } };
      const r = creds ? await sendWith(creds.phoneId, creds.token, payload) : await send(payload);
      return r.ok;
    },
  };
}
export type WhatsApp = ReturnType<typeof whatsapp>;
