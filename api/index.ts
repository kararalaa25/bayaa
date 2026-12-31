import { waitUntil } from '@vercel/functions';
import { fromEnv } from '../server/env.js';
let app: ReturnType<typeof fromEnv> | undefined;
const handler = async (req: Request) => (await (app ??= fromEnv(waitUntil))).fetch(req);
export { handler as GET, handler as POST, handler as PUT, handler as PATCH, handler as DELETE };
export const maxDuration = 60;
