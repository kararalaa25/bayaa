import { hmacHex, safeEqual, unb64, hmacB64 } from './crypto.js';
import type { Row } from './types.js';

const G = 'https://graph.instagram.com',
  V = 'v27.0';
export const SCOPES =
  'instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments';

export interface IgConfig {
  appId: string;
  appSecret: string;
  verifyToken: string;
  redirectUri: string;
  f?: typeof fetch;
}

export function instagram(c: IgConfig) {
  const f = c.f ?? fetch;
  async function call(url: string, init: RequestInit = {}) {
    const r = await f(url, { ...init, signal: AbortSignal.timeout(15_000) });
    const body = (await r.json().catch(() => ({}))) as Row;
    if (!r.ok)
      throw Object.assign(
        new Error(`Instagram ${r.status}: ${body.error?.message ?? body.error_message ?? 'unknown error'}`),
        { code: body.error?.code },
      );
    return body;
  }
  const post = (token: string, path: string, body: Row) =>
    call(`${G}/${V}/${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  return {
    loginUrl: (state: string) =>
      'https://www.instagram.com/oauth/authorize?' +
      new URLSearchParams({
        client_id: c.appId,
        redirect_uri: c.redirectUri,
        response_type: 'code',
        scope: SCOPES,
        state,
      }),
    /** code -> 1 hour token -> 60 day token -> account, then switch webhooks on for it. */
    async connect(code: string) {
      const short = await call('https://api.instagram.com/oauth/access_token', {
        method: 'POST',
        body: new URLSearchParams({
          client_id: c.appId,
          client_secret: c.appSecret,
          grant_type: 'authorization_code',
          redirect_uri: c.redirectUri,
          code: code.replace(/#_$/, ''),
        }),
      });
      const s = short.data?.[0] ?? short;
      const long = await call(
        `${G}/access_token?` +
          new URLSearchParams({
            grant_type: 'ig_exchange_token',
            client_secret: c.appSecret,
            access_token: s.access_token,
          }),
      );
      const me = await call(
        `${G}/${V}/me?` +
          new URLSearchParams({ fields: 'id,user_id,username', access_token: long.access_token }),
      );
      const igId = String(me.user_id);
      await call(
        `${G}/${V}/${igId}/subscribed_apps?` +
          new URLSearchParams({
            subscribed_fields: 'messages,messaging_postbacks,comments',
            access_token: long.access_token,
          }),
        { method: 'POST' },
      );
      return {
        igId,
        scopedId: String(me.id),
        username: String(me.username),
        token: String(long.access_token),
        expiresAt: Date.now() + long.expires_in * 1000,
      };
    },
    async refresh(token: string) {
      const r = await call(
        `${G}/refresh_access_token?` +
          new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: token }),
      );
      return { token: String(r.access_token), expiresAt: Date.now() + r.expires_in * 1000 };
    },
    async profile(token: string, igsid: string) {
      return call(
        `${G}/${V}/${encodeURIComponent(igsid)}?` +
          new URLSearchParams({ fields: 'name,username', access_token: token }),
      ).catch(() => ({}) as Row);
    },
    send: (token: string, igId: string, to: string, text: string, human = false) =>
      post(token, `${igId}/messages`, {
        recipient: { id: to },
        message: { text },
        ...(human ? { messaging_type: 'MESSAGE_TAG', tag: 'HUMAN_AGENT' } : {}),
      }),
    privateReply: (token: string, igId: string, commentId: string, text: string) =>
      post(token, `${igId}/messages`, { recipient: { comment_id: commentId }, message: { text } }),
    async validSignature(raw: string, header: string | undefined) {
      return !!header && safeEqual(header, 'sha256=' + (await hmacHex(c.appSecret, raw)));
    },
    /** Meta signs "app removed" and "delete my data" calls this way. */
    async signedRequest(v: string): Promise<Row | null> {
      const [sig, payload] = v.split('.');
      if (!sig || !payload || !safeEqual(sig, await hmacB64(c.appSecret, payload))) return null;
      return JSON.parse(new TextDecoder().decode(unb64(payload)));
    },
    verifyToken: c.verifyToken,
  };
}
export type Instagram = ReturnType<typeof instagram>;

/** Instagram allows 1000 bytes a message, and an Arabic letter takes two. */
export function splitText(text: string, max = 1000) {
  const size = (s: string) => new TextEncoder().encode(s).length;
  const out: string[] = [];
  let cur = '';
  const push = () => {
    if (cur.trim()) out.push(cur.trim());
    cur = '';
  };
  for (const part of text.split(/(?<=[\n.؟!?،]\s*)|(?<=\s)/)) {
    if (size(cur + part) > max) push();
    if (size(part) > max)
      for (const ch of part) {
        if (size(cur + ch) > max) push();
        cur += ch;
      }
    else cur += part;
  }
  push();
  return out;
}
