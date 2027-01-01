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
      const text =
        `طلب جديد #${order.num}\n` +
        `الزبون: ${order.name} (${order.phone})\n` +
        `المنتجات: ${items}\n` +
        `العنوان: ${order.governorate} - ${order.address}\n` +
        `المجموع: ${Number(order.total).toLocaleString('en-US')} د.ع`;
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
      const r = creds ? await sendWith(creds.phoneId, creds.token, payload) : await send(payload);
      if (!r.ok) console.error('whatsapp order failed:', r.status, (await r.text()).slice(0, 200));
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
