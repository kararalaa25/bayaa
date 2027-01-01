import { hmacHex, safeEqual, unb64, hmacB64 } from './crypto.js';
import type { Row } from './types.js';

const G = 'https://graph.instagram.com',
  FG = 'https://graph.facebook.com',
  V = 'v27.0',
  TEN_YEARS = 10 * 365 * 864e5;
export const SCOPES =
  'instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments';

export interface IgConfig {
  appId: string;
  appSecret: string;
  verifyToken: string;
  redirectUri: string;
  /** Set for Meta's newer Unified login (Facebook Login for Business configuration ID). */
  configId?: string;
  f?: typeof fetch;
}

export function instagram(c: IgConfig) {
  const f = c.f ?? fetch;
  const unified = !!c.configId;
  const graph = unified ? FG : G;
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
    call(`${graph}/${V}/${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  return {
    loginUrl: (state: string) =>
      unified
        ? `https://www.facebook.com/${V}/dialog/oauth?` +
          new URLSearchParams({
            client_id: c.appId,
            redirect_uri: c.redirectUri,
            config_id: c.configId!,
            response_type: 'code',
            prompt: 'login',
            state,
          })
        : 'https://www.instagram.com/oauth/authorize?' +
          new URLSearchParams({
            client_id: c.appId,
            redirect_uri: c.redirectUri,
            response_type: 'code',
            scope: SCOPES,
            state,
          }),
    /** code -> access token -> Instagram account, then switch webhooks on for it. */
    async connect(code: string) {
      const cleanCode = code.replace(/#_$/, '');
      let token: string, igId: string, scopedId: string, username: string, expiresAt: number;
      if (unified) {
        const res = await call(
          `${FG}/${V}/oauth/access_token?` +
            new URLSearchParams({
              client_id: c.appId,
              client_secret: c.appSecret,
              redirect_uri: c.redirectUri,
              code: cleanCode,
            }),
        );
        token = String(res.access_token);
        expiresAt = res.expires_in ? Date.now() + Number(res.expires_in) * 1000 : Date.now() + TEN_YEARS;
        const dbg = await call(
          `${FG}/${V}/debug_token?` +
            new URLSearchParams({
              input_token: token,
              access_token: `${c.appId}|${c.appSecret}`,
            }),
        );
        const data = (dbg.data ?? {}) as Row;
        const scopes = Array.isArray(data.granular_scopes) ? (data.granular_scopes as Row[]) : [];
        const match = scopes.find(
          s =>
            (s.scope === 'instagram_basic' || s.scope === 'instagram_manage_messages') &&
            Array.isArray(s.target_ids) &&
            s.target_ids.length > 0,
        );
        if (match) igId = String(match.target_ids[0]);
        else {
          const list = await call(
            `${FG}/${V}/me/assigned_instagram_accounts?` +
              new URLSearchParams({ fields: 'id,username', access_token: token }),
          );
          if (!list.data?.[0]?.id) throw new Error('No Instagram account granted');
          igId = String(list.data[0].id);
        }
        scopedId = String(data.user_id ?? igId);
        const me = await call(
          `${FG}/${V}/${igId}?` + new URLSearchParams({ fields: 'id,username', access_token: token }),
        );
        username = String(me.username ?? igId);
      } else {
        const short = await call('https://api.instagram.com/oauth/access_token', {
          method: 'POST',
          body: new URLSearchParams({
            client_id: c.appId,
            client_secret: c.appSecret,
            grant_type: 'authorization_code',
            redirect_uri: c.redirectUri,
            code: cleanCode,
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
        token = String(long.access_token);
        expiresAt = Date.now() + long.expires_in * 1000;
        const me = await call(
          `${G}/${V}/me?` + new URLSearchParams({ fields: 'id,user_id,username', access_token: token }),
        );
        igId = String(me.user_id);
        scopedId = String(me.id);
        username = String(me.username);
      }
      await call(
        `${graph}/${V}/${igId}/subscribed_apps?` +
          new URLSearchParams({
            subscribed_fields: 'messages,messaging_postbacks,comments',
            access_token: token,
          }),
        { method: 'POST' },
      );
      return { igId, scopedId, username, token, expiresAt };
    },
    async refresh(token: string) {
      if (unified) return { token, expiresAt: Date.now() + TEN_YEARS };
      const r = await call(
        `${G}/refresh_access_token?` +
          new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: token }),
      );
      return { token: String(r.access_token), expiresAt: Date.now() + r.expires_in * 1000 };
    },
    async profile(token: string, igsid: string) {
      return call(
        `${graph}/${V}/${encodeURIComponent(igsid)}?` +
          new URLSearchParams({ fields: 'name,username', access_token: token }),
      ).catch(() => ({}) as Row);
    },
    send: (token: string, igId: string, to: string, text: string, human = false) =>
      post(token, `${igId}/messages`, {
        recipient: { id: to },
        message: { text },
        ...(human ? { messaging_type: 'MESSAGE_TAG', tag: 'HUMAN_AGENT' } : {}),
      }),
    sendImage: (token: string, igId: string, to: string, url: string, human = false) =>
      post(token, `${igId}/messages`, {
        recipient: { id: to },
        message: { attachment: { type: 'image', payload: { url, is_reusable: true } } },
        ...(human ? { messaging_type: 'MESSAGE_TAG', tag: 'HUMAN_AGENT' } : {}),
      }),
    sendCard: (
      token: string,
      igId: string,
      to: string,
      card: {
        title: string;
        subtitle: string;
        image_url?: string;
        buttons?: { type: 'postback' | 'web_url'; title: string; payload?: string; url?: string }[];
      },
      human = false,
    ) =>
      post(token, `${igId}/messages`, {
        recipient: { id: to },
        message: {
          attachment: {
            type: 'template',
            payload: {
              template_type: 'generic',
              elements: [
                {
                  title: card.title.slice(0, 80),
                  subtitle: card.subtitle.slice(0, 80),
                  ...(card.image_url ? { image_url: card.image_url } : {}),
                  ...(card.buttons?.length
                    ? {
                        buttons: card.buttons.slice(0, 3).map(b => ({
                          ...b,
                          title: b.title.slice(0, 20),
                        })),
                      }
                    : {}),
                },
              ],
            },
          },
        },
        ...(human ? { messaging_type: 'MESSAGE_TAG', tag: 'HUMAN_AGENT' } : {}),
      }),
    privateReply: (token: string, igId: string, commentId: string, text: string) =>
      post(token, `${igId}/messages`, { recipient: { comment_id: commentId }, message: { text } }),
    replyComment: (token: string, commentId: string, text: string) =>
      post(token, `${commentId}/replies`, { message: text }),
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
