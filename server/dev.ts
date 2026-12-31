import { serve } from '@hono/node-server';
import { fromEnv } from './env.js';
const app = await fromEnv();
serve({ fetch: app.fetch, port: 8787 }, i => console.log(`API on http://localhost:${i.port}`));
