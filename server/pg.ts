import postgres from 'postgres';
import type { Store, Where } from './store.js';
import type { Row } from './types.js';

const JSON_COLS = new Set(['info', 'aliases', 'variants', 'images', 'draft', 'items', 'sub']);

export function pgStore(url: string): Store & { end(): Promise<void> } {
  const cleanUrl = url.replace(/([?&])channel_binding=require(&|$)/, (_, a, b) => (b ? a : ''));
  const sql = postgres(cleanUrl, {
    max: 5,
    idle_timeout: 20,
    prepare: false, // works through Supabase's transaction pooler
    types: { big: { to: 20, from: [20], serialize: String, parse: Number } } as any,
  });
  let ensured: Promise<void> | null = null;
  const ensure = () =>
    (ensured ??= sql
      .unsafe(
        `alter table if exists bayaa.products add column if not exists images jsonb not null default '[]';
         create table if not exists bayaa.media (
           id text primary key, shop_id text not null references bayaa.shops(id) on delete cascade,
           mime text not null, data text not null, created_at bigint not null
         );
         create table if not exists bayaa.wa_deliveries (
           id text primary key, shop_id text not null references bayaa.shops(id) on delete cascade,
           wamid text unique, idempotency_key text unique, template text not null, recipient text not null,
           status text not null default 'queued', error text, created_at bigint not null, updated_at bigint not null
         );`,
      )
      .then(() => undefined)
      .catch(e => {
        console.error('pg ensure schema:', e.message);
      }));
  const T = (n: string) => sql(`bayaa.${n}`);
  const enc = (r: Row) =>
    Object.fromEntries(
      Object.entries(r)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, JSON_COLS.has(k) && v !== null ? sql.json(v) : v]),
    ) as Row;
  const cond = (w: Where) => {
    const parts = Object.entries(w).flatMap(([k, v]) => {
      if (Array.isArray(v)) return [v.length ? sql`${sql(k)} in ${sql(v)}` : sql`false`];
      if (v === null) return [sql`${sql(k)} is null`];
      if (typeof v === 'object')
        return [
          ...(v.gte !== undefined ? [sql`${sql(k)} >= ${v.gte}`] : []),
          ...(v.lt !== undefined ? [sql`${sql(k)} < ${v.lt}`] : []),
        ];
      return [sql`${sql(k)} = ${v}`];
    });
    if (!parts.length) throw new Error('empty where');
    return parts.reduce((a, b) => sql`${a} and ${b}`);
  };
  const s: Store = {
    async insert(n, row) {
      await ensure();
      return (await sql`insert into ${T(n)} ${sql(enc(row))} on conflict do nothing returning *`)[0] ?? null;
    },
    async list(n, w, o = {}) {
      await ensure();
      const order = o.order
        ? sql`order by ${sql(o.order.replace('-', ''))} ${o.order.startsWith('-') ? sql`desc` : sql`asc`}`
        : sql``;
      return [
        ...(await sql`select * from ${T(n)} where ${cond(w)} ${order} ${o.limit ? sql`limit ${o.limit}` : sql``}`),
      ];
    },
    async get(n, w) {
      await ensure();
      return (await sql`select * from ${T(n)} where ${cond(w)} limit 1`)[0] ?? null;
    },
    async update(n, w, patch) {
      await ensure();
      return [...(await sql`update ${T(n)} set ${sql(enc(patch))} where ${cond(w)} returning *`)];
    },
    async add(n, id, col, by, lim = {}) {
      return (
        (
          await sql`update ${T(n)} set ${sql(col)} = ${sql(col)} + ${by} where id = ${id} and ${sql(col)} is not null
        ${lim.min !== undefined ? sql`and ${sql(col)} + ${by} >= ${lim.min}` : sql``}
        ${lim.max !== undefined ? sql`and ${sql(col)} + ${by} <= ${lim.max}` : sql``} returning *`
        )[0] ?? null
      );
    },
    async del(n, w) {
      await sql`delete from ${T(n)} where ${cond(w)}`;
    },
  };
  return Object.assign(s, { end: () => sql.end() });
}
