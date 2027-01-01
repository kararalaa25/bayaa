import type { Row } from './types.js';

export type Where = Record<
  string,
  string | number | boolean | null | string[] | { gte?: number; lt?: number }
>;
export interface Store {
  /** Returns null when a unique value already exists. */
  insert(table: string, row: Row): Promise<Row | null>;
  list(table: string, where: Where, opt?: { order?: string; limit?: number }): Promise<Row[]>;
  get(table: string, where: Where): Promise<Row | null>;
  /** Atomic: only rows still matching `where` change, and they are returned. */
  update(table: string, where: Where, patch: Row): Promise<Row[]>;
  /** Atomic add. Refuses (null) if the result would leave [min, max]. */
  add(
    table: string,
    id: string,
    col: string,
    by: number,
    lim?: { min?: number; max?: number },
  ): Promise<Row | null>;
  del(table: string, where: Where): Promise<void>;
}

export const uid = () => crypto.randomUUID();

const UNIQUE: Record<string, string[][]> = {
  users: [['email']],
  members: [['shop_id', 'user_id']],
  channels: [['ig_id'], ['shop_id']],
  wa_channels: [['phone_id'], ['shop_id']],
  fb_channels: [['page_id'], ['shop_id']],
  customers: [['shop_id', 'ig_id']],
  conversations: [['shop_id', 'customer_id']],
  messages: [['mid']],
  orders: [['shop_id', 'num']],
  wa_deliveries: [['wamid'], ['idempotency_key']],
};
const DEFAULTS: Record<string, Row> = {
  shops: {
    plan: 'trial',
    usage: 0,
    usage_period: '',
    ai_on: true,
    auto_followup: false,
    tone: 'iraqi',
    info: {},
    order_seq: 0,
    paid_until: null,
    suspended: false,
    wanted_plan: null,
    owner_phone: null,
  },
  attempts: { count: 0 },
  products: { descr: '', compare_at: null, stock: null, aliases: [], variants: [], images: [], active: true },
  customers: { username: null, name: null, phone: null, governorate: null, address: null },
  conversations: {
    ai_on: true,
    interest: 0,
    interest_reason: '',
    need: null,
    draft: null,
    unread: false,
    counted_period: '',
    last_in_at: 0,
    last_at: 0,
    last_text: '',
    last_by: 'customer',
    followed_up_at: null,
    busy_until: 0,
    answered_id: '',
    retries: 0,
    force_ai: false,
  },
  messages: { mid: null, text: '', image: null, status: 'ok' },
  orders: { status: 'new', note: '', decided_at: null },
  questions: { answer: null },
  comment_rules: { active: true, hits: 0 },
  followups: { status: 'pending' },
  channels: { status: 'ok' },
  wa_deliveries: { wamid: null, idempotency_key: null, status: 'queued', error: null },
};

/** Used for local development without a database, for tests, and for the browser preview. */
export class MemoryStore implements Store {
  t: Record<string, Row[]> = {};
  private rows(n: string) {
    return (this.t[n] ??= []);
  }
  private hit(r: Row, w: Where) {
    return Object.entries(w).every(([k, v]) => {
      if (Array.isArray(v)) return v.includes(r[k]);
      if (v && typeof v === 'object')
        return (v.gte === undefined || r[k] >= v.gte) && (v.lt === undefined || r[k] < v.lt);
      return (r[k] ?? null) === v;
    });
  }
  async insert(n: string, row: Row) {
    const r = structuredClone({ ...DEFAULTS[n], ...row });
    const clash = this.rows(n).some(
      o => o.id === r.id || (UNIQUE[n] ?? []).some(ks => ks.every(k => r[k] != null && o[k] === r[k])),
    );
    if (clash) return null;
    this.rows(n).push(r);
    return structuredClone(r);
  }
  async list(n: string, w: Where, o: { order?: string; limit?: number } = {}) {
    let out = this.rows(n).filter(r => this.hit(r, w));
    if (o.order) {
      const desc = o.order.startsWith('-'),
        k = o.order.replace('-', '');
      out = out
        .map((r, i) => [r, i] as const)
        .sort((a, b) => (a[0][k] < b[0][k] ? -1 : a[0][k] > b[0][k] ? 1 : a[1] - b[1]) * (desc ? -1 : 1))
        .map(x => x[0]);
    }
    return structuredClone(out.slice(0, o.limit ?? 1e9));
  }
  async get(n: string, w: Where) {
    return (await this.list(n, w, { limit: 1 }))[0] ?? null;
  }
  async update(n: string, w: Where, patch: Row) {
    const hits = this.rows(n).filter(r => this.hit(r, w));
    hits.forEach(r => Object.assign(r, structuredClone(patch)));
    return structuredClone(hits);
  }
  async add(n: string, id: string, col: string, by: number, lim: { min?: number; max?: number } = {}) {
    const r = this.rows(n).find(x => x.id === id);
    if (!r || r[col] == null) return null;
    const v = r[col] + by;
    if ((lim.min !== undefined && v < lim.min) || (lim.max !== undefined && v > lim.max)) return null;
    r[col] = v;
    return structuredClone(r);
  }
  async del(n: string, w: Where) {
    this.t[n] = this.rows(n).filter(r => !this.hit(r, w));
  }
}
