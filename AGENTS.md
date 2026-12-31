# Bayaa بيّاع: rules for AI agents

An AI sales assistant for Instagram shops in Iraq, sold to many shops. It answers direct messages from each shop's own prices, fills in an order slip, and the owner accepts or rejects it. `README.md` covers setup, hosting and Meta.

The owner of this project writes in Iraqi Arabic or English and is not a professional programmer. Reply in the language they use, in plain words, and say what changed and how to see it.

## Commands
- `npm run dev`: http://localhost:5173. With no `DATABASE_URL` it runs on sample data and signs in by itself.
- `npm run check`: formats, type-checks, builds and tests. Run it before saying a change is done.
- `npm run setup`: creates `.env` with generated private keys.

## Map
- `server/types.ts` name, plans and prices, governorates
- `server/agent.ts` the AI's instructions, and `review()`, which checks every reply
- `server/brains.ts` AI providers and fallback order; `demoBrain` is the rules-only stand-in
- `server/engine.ts` messages, orders, stock, follow-ups, comments, retries
- `server/app.ts` the API. `server/instagram.ts` all calls to Meta
- `server/store.ts` in-memory store, `server/pg.ts` Postgres. Same interface: change both together
- `src/pages/` one file per dashboard page. `src/components/` shared parts. `src/lib.tsx` API client, language, theme, `Slip`
- `src/Site.tsx` landing page and sign-in. `src/style.css` all styles
- `preview/` runs the whole app in one browser page, on sample data

## Never break these
1. **No invented prices.** Every AI reply goes through `review()` before it is sent. Never send around it.
2. **The owner decides.** The AI collects orders; only a person accepts one.
3. **Shops stay apart.** Every query for shop data filters by `shop_id` from the session, never from the request.
4. **One answer per message.** Keep the `busy_until` and `answered_id` logic in `answer()`.
5. **24 hour window.** The AI never messages a customer more than 24 hours after their last message. Instagram allows 1000 bytes per message, about 500 Arabic letters: use `splitText`.
6. **Webhooks** are refused unless Meta's signature is valid. Instagram tokens are stored encrypted.
7. **Secrets** live only in `.env` or the host's settings. Never print, commit or paste them.
8. Free AI keys are for made-up customers only. Real customers need a paid key.

## Conventions
- Files imported by the server use `.js` endings in imports, even for `.ts` files: Vercel needs it.
- Every visible word has both languages: `t('عربي', 'English')`. Arabic is Iraqi, friendly and short. Check both, right to left and left to right.
- Database changes go at the end of `db/schema.sql` as `add column if not exists` or `create table if not exists`, plus the default in `DEFAULTS` in `server/store.ts`. New JSON columns also go in `JSON_COLS` in `server/pg.ts`. Deploying runs that file, so it must be safe to run again.
- New server behaviour gets a test in `tests/core.test.ts`. The tests run on memory and, with `TEST_DATABASE_URL`, on Postgres. Use only an empty database: the tests erase the `bayaa` schema.
- Buttons that wait use `Btn`. Deleting uses `Remove`, which asks first.

## Design
Based on the carbon-copy receipt books Iraqi shops use. Ballpoint blue is the ink. Yellow is for the order slip and the one main action on public pages. Red means a person is needed. Lalezar for headings and big numbers, IBM Plex Sans Arabic for everything else. No emoji as icons, no purple gradients. Colours are variables at the top of `src/style.css`, with a dark version. Check phone width (390px), dark mode and reduced motion.
