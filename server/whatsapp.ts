/** WhatsApp Cloud API helper: sends Meta-approved Utility templates and interactive alerts with retries. */
import { hmacHex, safeEqual } from './crypto.js';
import type { Row } from './types.js';

const G = 'https://graph.facebook.com',
  V = 'v27.0';

export type WaDeliveryStatus = 'queued' | 'sent' | 'delivered' | 'read' | 'failed';

/** Maps 1-to-1 to bayaa_new_order template placeholders {{1}}..{{5}}. */
export interface NewOrderNotification {
  orderId: string;
  /** {{1}} Order number (e.g. "1234") */
  orderNum: string;
  /** {{2}} Customer name and phone (e.g. "علي (07701234567)") */
  customer: string;
  /** {{3}} Items summary (e.g. "عطر عود ×1") */
  items: string;
  /** {{4}} Governorate & address (e.g. "بغداد - الكرادة") */
  address: string;
  /** {{5}} Formatted total (e.g. "55,000 د.ع") */
  total: string;
}

/** Maps 1-to-1 to bayaa_complaint_update template placeholders {{1}}..{{3}}. */
export interface ComplaintUpdateNotification {
  /** {{1}} Order number or chat reference (e.g. "1042") */
  orderRef: string;
  /** {{2}} Current status (e.g. "يحتاج رد الفريق") */
  status: string;
  /** {{3}} Short details (e.g. "علي: تأخر في التوصيل") */
  details: string;
}

export interface WaSendResult {
  ok: boolean;
  wamid?: string;
  template?: string;
  error?: string;
}

export interface WaConfig {
  token: string;
  phoneId: string;
  appSecret: string;
  verifyToken: string;
  /** Meta-approved Utility template name for new orders (e.g. "bayaa_new_order"). */
  orderTemplate?: string;
  /** Set true only if the approved orderTemplate includes 2 Quick Reply buttons (موافق / رفض). */
  orderTemplateButtons?: boolean;
  /** Meta-approved Utility template name for complaints / team alerts (e.g. "bayaa_complaint_update"). */
  alertTemplate?: string;
  /** Template language code, defaults to "ar". */
  orderTemplateLang?: string;
  /** Base retry delay in ms for 429/5xx backoff (defaults to 400ms; set 1 in tests). */
  retryDelayMs?: number;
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

/**
 * Meta WhatsApp Cloud API rejects template text params that are empty, contain
 * newlines/tabs, or have >4 consecutive spaces. This guarantees every param is valid.
 */
export function cleanWaParam(v: string | number | null | undefined, max = 200, fallback = '-'): string {
  const s = String(v ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, max);
  return s || fallback;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export function whatsapp(c: WaConfig) {
  const f = c.f ?? fetch;
  const lang = c.orderTemplateLang || 'ar';
  const baseDelay = c.retryDelayMs ?? 400;

  async function postJson(
    phoneId: string,
    token: string,
    body: Row,
  ): Promise<{ ok: boolean; wamid?: string; error?: string }> {
    const url = `${G}/${V}/${phoneId}/messages`;
    const payload = JSON.stringify({ messaging_product: 'whatsapp', ...body });
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await f(url, {
          method: 'POST',
          signal: AbortSignal.timeout(10_000),
          headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
          },
          body: payload,
        });
        if (r.ok) {
          const data = (await r.json().catch(() => ({}))) as Row;
          const wamid = data.messages?.[0]?.id ? String(data.messages[0].id) : undefined;
          return { ok: true, wamid };
        }
        const errText = (await r.text().catch(() => '')).slice(0, 240);
        if ((r.status === 429 || r.status >= 500) && attempt < 2) {
          const retryAfter = Number(r.headers?.get?.('retry-after') ?? 0);
          await sleep(retryAfter > 0 ? Math.min(retryAfter * 1000, 3000) : baseDelay * 2 ** attempt);
          continue;
        }
        return { ok: false, error: `HTTP ${r.status}: ${errText}` };
      } catch (e: any) {
        if (attempt < 2) {
          await sleep(baseDelay * 2 ** attempt);
          continue;
        }
        return { ok: false, error: e?.message ?? 'network error' };
      }
    }
    return { ok: false, error: 'exhausted retries' };
  }

  const call = (body: Row, creds?: { phoneId: string; token: string }) =>
    postJson(creds?.phoneId ?? c.phoneId, creds?.token ?? c.token, body);

  return {
    verifyToken: c.verifyToken,
    async validSignature(raw: string, header: string | undefined) {
      return !!header && safeEqual(header, 'sha256=' + (await hmacHex(c.appSecret, raw)));
    },

    /** Sends bayaa_new_order ({{1}}..{{5}}) if configured, falling back to interactive buttons. */
    async sendNewOrder(
      to: string,
      dto: NewOrderNotification,
      creds?: { phoneId: string; token: string },
    ): Promise<WaSendResult> {
      const phone = normWaPhone(to);
      if (!phone) return { ok: false, error: 'invalid phone' };
      const p1 = cleanWaParam(dto.orderNum, 40);
      const p2 = cleanWaParam(dto.customer, 120);
      const p3 = cleanWaParam(dto.items, 200);
      const p4 = cleanWaParam(dto.address, 200);
      const p5 = cleanWaParam(dto.total, 60);

      if (c.orderTemplate) {
        const components: Row[] = [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: p1 },
              { type: 'text', text: p2 },
              { type: 'text', text: p3 },
              { type: 'text', text: p4 },
              { type: 'text', text: p5 },
            ],
          },
        ];
        if (c.orderTemplateButtons) {
          components.push(
            {
              type: 'button',
              sub_type: 'quick_reply',
              index: '0',
              parameters: [{ type: 'payload', payload: `accept:${dto.orderId}` }],
            },
            {
              type: 'button',
              sub_type: 'quick_reply',
              index: '1',
              parameters: [{ type: 'payload', payload: `reject:${dto.orderId}` }],
            },
          );
        }
        const res = await call(
          {
            to: phone,
            type: 'template',
            template: { name: c.orderTemplate, language: { code: lang }, components },
          },
          creds,
        );
        if (res.ok) return { ...res, template: c.orderTemplate };
        console.error('whatsapp template order failed:', res.error);
      }

      const text =
        `طلب جديد #${p1}\n` + `الزبون: ${p2}\n` + `المنتجات: ${p3}\n` + `العنوان: ${p4}\n` + `المجموع: ${p5}`;
      const res = await call(
        {
          to: phone,
          type: 'interactive',
          interactive: {
            type: 'button',
            body: { text: text.slice(0, 1024) },
            action: {
              buttons: [
                { type: 'reply', reply: { id: `accept:${dto.orderId}`, title: 'موافق' } },
                { type: 'reply', reply: { id: `reject:${dto.orderId}`, title: 'رفض' } },
              ],
            },
          },
        },
        creds,
      );
      if (!res.ok) console.error('whatsapp order failed:', res.error);
      return { ...res, template: 'interactive:order' };
    },

    /** Backwards-compatible wrapper accepting a raw order Row. */
    async sendOrder(to: string, order: Row, creds?: { phoneId: string; token: string }) {
      const items = (order.items as Row[]).map(i => `${i.name} ×${i.qty}`).join('، ');
      return this.sendNewOrder(
        to,
        {
          orderId: String(order.id),
          orderNum: String(order.num),
          customer: `${order.name} (${order.phone})`,
          items,
          address: `${order.governorate} - ${order.address}`,
          total: `${Number(order.total).toLocaleString('en-US')} د.ع`,
        },
        creds,
      );
    },

    /** Sends bayaa_complaint_update ({{1}}..{{3}}) if configured, falling back to plain text. */
    async sendComplaintUpdate(
      to: string,
      dto: ComplaintUpdateNotification,
      creds?: { phoneId: string; token: string },
    ): Promise<WaSendResult> {
      const phone = normWaPhone(to);
      if (!phone) return { ok: false, error: 'invalid phone' };
      const p1 = cleanWaParam(dto.orderRef, 60);
      const p2 = cleanWaParam(dto.status, 120);
      const p3 = cleanWaParam(dto.details, 300);

      if (c.alertTemplate) {
        const res = await call(
          {
            to: phone,
            type: 'template',
            template: {
              name: c.alertTemplate,
              language: { code: lang },
              components: [
                {
                  type: 'body',
                  parameters: [
                    { type: 'text', text: p1 },
                    { type: 'text', text: p2 },
                    { type: 'text', text: p3 },
                  ],
                },
              ],
            },
          },
          creds,
        );
        if (res.ok) return { ...res, template: c.alertTemplate };
        console.error('whatsapp template alert failed:', res.error);
      }

      const res = await call(
        {
          to: phone,
          type: 'text',
          text: { body: `${p2} (${p1})\n${p3}`.slice(0, 4096) },
        },
        creds,
      );
      return { ...res, template: 'text:alert' };
    },

    /** Backwards-compatible helper for quick team alerts. */
    async sendAlert(
      to: string,
      title: string,
      body: string,
      creds?: { phoneId: string; token: string },
      orderRef = 'محادثة',
    ) {
      return this.sendComplaintUpdate(to, { orderRef, status: title, details: body }, creds);
    },

    async sendText(to: string, text: string, creds?: { phoneId: string; token: string }) {
      const phone = normWaPhone(to);
      if (!phone) return false;
      const res = await call({ to: phone, type: 'text', text: { body: text.slice(0, 4096) } }, creds);
      return res.ok;
    },
  };
}
export type WhatsApp = ReturnType<typeof whatsapp>;
