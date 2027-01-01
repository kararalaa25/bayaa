-- Everything lives in its own schema, so Supabase's public REST API never exposes it.
create schema if not exists bayaa;
set search_path to bayaa;

create table if not exists users (
  id text primary key, email text not null unique, name text not null, pass text not null, created_at bigint not null
);
create table if not exists sessions (
  id text primary key, user_id text not null references users(id) on delete cascade, expires_at bigint not null
);
create table if not exists attempts (id text primary key, count int not null default 0, reset_at bigint not null);

create table if not exists shops (
  id text primary key, name text not null, plan text not null default 'trial',
  usage int not null default 0, usage_period text not null default '',
  ai_on boolean not null default true, auto_followup boolean not null default false,
  tone text not null default 'iraqi', info jsonb not null default '{}', order_seq int not null default 0,
  created_at bigint not null
);
create table if not exists members (
  id text primary key, shop_id text not null references shops(id) on delete cascade,
  user_id text not null references users(id) on delete cascade, role text not null, created_at bigint not null,
  unique (shop_id, user_id)
);
create table if not exists invites (
  id text primary key, shop_id text not null references shops(id) on delete cascade, role text not null, expires_at bigint not null
);
create table if not exists channels (
  id text primary key, shop_id text not null unique references shops(id) on delete cascade,
  ig_id text not null unique, scoped_id text, username text not null, token_enc text not null, token_expires_at bigint not null,
  status text not null default 'ok', created_at bigint not null
);
create table if not exists products (
  id text primary key, shop_id text not null references shops(id) on delete cascade,
  name text not null, descr text not null default '', price bigint not null, compare_at bigint, stock int,
  aliases jsonb not null default '[]', variants jsonb not null default '[]', active boolean not null default true,
  created_at bigint not null
);
create index if not exists products_shop on products (shop_id);
create table if not exists customers (
  id text primary key, shop_id text not null references shops(id) on delete cascade, ig_id text not null,
  username text, name text, phone text, governorate text, address text, created_at bigint not null,
  unique (shop_id, ig_id)
);
create table if not exists conversations (
  id text primary key, shop_id text not null references shops(id) on delete cascade,
  customer_id text not null references customers(id) on delete cascade, channel text not null,
  ai_on boolean not null default true, interest int not null default 0, interest_reason text not null default '',
  need text, draft jsonb, unread boolean not null default false, counted_period text not null default '',
  last_in_at bigint not null default 0, last_at bigint not null default 0, last_text text not null default '',
  last_by text not null default 'customer', followed_up_at bigint, created_at bigint not null,
  unique (shop_id, customer_id)
);
create index if not exists conversations_recent on conversations (shop_id, last_at desc);
create table if not exists messages (
  id text primary key, shop_id text not null references shops(id) on delete cascade,
  conversation_id text not null references conversations(id) on delete cascade,
  mid text unique, sender text not null, text text not null default '', image text,
  status text not null default 'ok', created_at bigint not null
);
create index if not exists messages_conv on messages (conversation_id, created_at);
create table if not exists orders (
  id text primary key, shop_id text not null references shops(id) on delete cascade, num int not null,
  conversation_id text references conversations(id) on delete set null,
  customer_id text references customers(id) on delete set null,
  name text not null, phone text not null, governorate text not null, address text not null,
  items jsonb not null, subtotal bigint not null, delivery bigint not null, total bigint not null,
  status text not null default 'new', note text not null default '', created_at bigint not null, decided_at bigint,
  unique (shop_id, num)
);
create index if not exists orders_recent on orders (shop_id, created_at desc);
create table if not exists questions (
  id text primary key, shop_id text not null references shops(id) on delete cascade,
  conversation_id text references conversations(id) on delete set null,
  question text not null, answer text, created_at bigint not null
);
create index if not exists questions_shop on questions (shop_id);
create table if not exists comment_rules (
  id text primary key, shop_id text not null references shops(id) on delete cascade,
  keyword text not null, reply text not null, active boolean not null default true, hits int not null default 0,
  created_at bigint not null
);
create table if not exists followups (
  id text primary key, shop_id text not null references shops(id) on delete cascade,
  conversation_id text not null references conversations(id) on delete cascade,
  text text not null, status text not null default 'pending', created_at bigint not null
);
create index if not exists followups_shop on followups (shop_id, status);
-- Instagram may deliver the same event twice; the first insert wins.
create table if not exists seen (id text primary key, created_at bigint not null);

-- Added later; safe to run again on an existing database.
alter table shops add column if not exists paid_until bigint;
alter table shops add column if not exists suspended boolean not null default false;
alter table shops add column if not exists wanted_plan text;
alter table conversations add column if not exists busy_until bigint not null default 0;
alter table conversations add column if not exists answered_id text not null default '';
alter table conversations add column if not exists retries int not null default 0;
create index if not exists conversations_waiting on conversations (last_in_at) where last_by = 'customer';
create table if not exists resets (
  id text primary key, user_id text not null references users(id) on delete cascade, expires_at bigint not null
);
create table if not exists push_subs (
  id text primary key, user_id text not null references users(id) on delete cascade,
  shop_id text not null references shops(id) on delete cascade, sub jsonb not null, created_at bigint not null
);
create index if not exists push_subs_shop on push_subs (shop_id);
create table if not exists admin_log (
  id text primary key, admin text not null, shop_id text, action text not null, created_at bigint not null
);
alter table shops add column if not exists owner_phone text;
create table if not exists wa_channels (
  id text primary key, shop_id text not null unique references shops(id) on delete cascade,
  phone_id text not null unique, display_phone text not null, token_enc text not null,
  status text not null default 'ok', created_at bigint not null
);
create table if not exists fb_channels (
  id text primary key, shop_id text not null unique references shops(id) on delete cascade,
  page_id text not null unique, page_name text not null, token_enc text not null,
  status text not null default 'ok', created_at bigint not null
);
alter table products add column if not exists images jsonb not null default '[]';
create table if not exists media (
  id text primary key, shop_id text not null references shops(id) on delete cascade,
  mime text not null, data text not null, created_at bigint not null
);
create index if not exists media_shop on media (shop_id);
create table if not exists wa_deliveries (
  id text primary key, shop_id text not null references shops(id) on delete cascade,
  wamid text unique, idempotency_key text unique, template text not null, recipient text not null,
  status text not null default 'queued', error text, created_at bigint not null, updated_at bigint not null
);
create index if not exists wa_deliveries_shop on wa_deliveries (shop_id, created_at desc);
alter table conversations add column if not exists force_ai boolean not null default false;
