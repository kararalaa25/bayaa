# Bayaa بيّاع

An AI sales assistant for Instagram shops in Iraq. It answers direct messages from the shop's own prices and details, collects the order, and the owner accepts or rejects it. Arabic and English.

## Run it now
```
npm install
npm run dev          # http://localhost:5173, sample shop, no keys needed
npm test             # set TEST_DATABASE_URL to an EMPTY database to test Postgres too (it drops the bayaa schema)
```
Without an AI key, replies come from simple rules.

## Choosing the AI
Copy `.env.example` to `.env`, paste your keys there (never in a chat or in the code), and list the models in `AI_MODELS`:
```
GEMINI_API_KEY=...
GROQ_API_KEY=...
AI_MODELS=gemini/gemini-3.1-flash-lite, groq/openai/gpt-oss-120b
```
The first one answers. If it fails or reaches its limit, the next takes over. Supported: claude, gemini, groq, nvidia, openrouter, cerebras, mistral. Copy exact model names from each provider's site.
Then `npm run dev` and use "Test as a customer". Every reply still goes through the price check, whichever model wrote it.

**FreeLLMAPI app on your Mac:** open it, copy the unified key from its dashboard, then
```
FREELLM_API_KEY=freellmapi-...
AI_MODELS=freellm/auto
```
It must be open while you test. The Mac app is expected at `http://127.0.0.1:31415/v1`; if its dashboard shows another address (Terminal and Docker installs use `http://localhost:3001/v1`), put that in `FREELLM_URL`. It cannot serve the online version: that server cannot reach your computer.

Free keys are for testing with made-up customers. Before a real shop connects, use a paid key: free tiers may use the chats for training, and some (NVIDIA) do not allow production use.

## Put it online
1. **Database.** Any Postgres works: Neon from Vercel's Storage tab (sets `DATABASE_URL` for you) or Supabase. Each deployment creates or updates the tables, in a private `bayaa` schema.
2. **Hosting.** Import the project in Vercel and add every variable from `.env.example`. The scheduled job in `vercel.json` needs a Pro plan.
3. **Meta app** at developers.facebook.com, use case "Manage messaging and content on Instagram", API setup with Instagram login:
   - Redirect URL: `APP_URL/api/instagram/callback`
   - Webhook: `APP_URL/api/webhooks/instagram`, your `IG_VERIFY_TOKEN`, fields `messages`, `messaging_postbacks`, `comments`
   - Deauthorize: `APP_URL/api/instagram/deauthorize`
   - Data deletion: `APP_URL/api/instagram/data-deletion`
   - Privacy policy: `APP_URL/privacy` (have it reviewed first)
4. **Your own shop** works at this point: add its account as a tester in the Meta app.
5. **Other people's shops** need Business Verification and App Review (Advanced Access) for `instagram_business_basic`, `instagram_business_manage_messages`, `instagram_business_manage_comments`, and Human Agent if you want to reply by hand after 24 hours.

## Where things are
| | |
|---|---|
| `server/types.ts` | Name, plans and prices, governorates |
| `server/agent.ts` | What the AI is told, and the checks on every reply |
| `server/engine.ts` | Messages, orders, stock, follow-ups, comments |
| `server/instagram.ts` | Everything that talks to Meta |
| `server/app.ts` | The API |
| `src/` | Landing page and dashboard |
| `db/schema.sql` | Tables |

## Running the business
Put your email in `ADMIN_EMAILS` and sign up with it: an **Admin** page appears with every shop, its plan, usage and end date. When a shop pays you, press Manage, choose the plan and months, and it switches on. When the time runs out, the AI stops for that shop until you renew it. Every change is kept in `admin_log`.

## How it stays reliable
- Each message is answered once, even if Instagram sends it twice or two arrive together, and in the order the customer sent them.
- `vercel.json` runs a job every 30 minutes, which lets a free database sleep in between. With paying shops on a paid database, change it to `*/5 * * * *`. It retries messages left without a reply (up to three times, then tells the owner), drafts follow-ups and renews Instagram tokens.
- `GET /api/health` checks the server and database: point an uptime monitor at it.

## Not built yet
Card or wallet payments (you confirm payments on the Admin page), WhatsApp, voice messages (passed to the owner), stock per size or colour.
