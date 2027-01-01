import { DECISION_SCHEMA, latinDigits, normPhone, priceOrder } from './agent.js';
import { GOVS, type Brain, type Decision, type Row } from './types.js';

/** ---------- Claude ---------- */
export function claudeBrain(key: string, model = 'claude-haiku-5-5', f: typeof fetch = fetch): Brain {
  return async ({ system, history, note }) => {
    const messages: Row[] = [];
    for (const h of history) {
      const content: Row[] = [];
      if (h.image) {
        const img = await loadImage(h.image, f);
        if (img) content.push(img);
      }
      content.push({ type: 'text', text: h.text || (h.image ? '(the customer sent a photo)' : '…') });
      const last = messages.at(-1);
      if (last?.role === h.role) last.content.push(...content);
      else messages.push({ role: h.role, content });
    }
    if (messages[0]?.role === 'assistant')
      messages.unshift({ role: 'user', content: [{ type: 'text', text: '(start of chat)' }] });
    if (note)
      messages.at(-1)!.content.push({
        type: 'text',
        text: `<system_check>Your previous draft was not sent. ${note} Write a corrected answer.</system_check>`,
      });
    const res = await f('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: AbortSignal.timeout(40_000),
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model,
        max_tokens: 4000,
        system: [
          {
            type: 'text',
            text: system + '\n\nAlways answer by calling the respond tool.',
            cache_control: { type: 'ephemeral' },
          },
        ],
        tools: [
          {
            name: 'respond',
            description: 'Send the reply and record what was learned',
            strict: true,
            input_schema: DECISION_SCHEMA,
          },
        ],
        // Some larger models refuse forced tool use, so only Haiku is forced.
        tool_choice: { type: model.includes('haiku') ? 'any' : 'auto' },
        messages,
      }),
    });
    if (!res.ok) throw new Error(`Claude ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const use = ((await res.json()) as Row).content.find((c: Row) => c.type === 'tool_use');
    if (!use) throw new Error('Claude gave no structured answer');
    return use.input as Decision;
  };
}

/** ---------- Gemini, NVIDIA, Groq and others that speak the OpenAI format ---------- */
export const PROVIDERS: Record<string, { url: string; images?: boolean; timeout?: number }> = {
  // The FreeLLMAPI app on your own computer. It tries several services itself, so it gets longer.
  freellm: { url: 'http://127.0.0.1:31415/v1', timeout: 45_000 },
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/openai', images: true },
  nvidia: { url: 'https://integrate.api.nvidia.com/v1' },
  groq: { url: 'https://api.groq.com/openai/v1' },
  openrouter: { url: 'https://openrouter.ai/api/v1' },
  cerebras: { url: 'https://api.cerebras.ai/v1' },
  mistral: { url: 'https://api.mistral.ai/v1' },
};
export function openaiBrain(
  provider: string,
  key: string,
  model: string,
  f: typeof fetch = fetch,
  url?: string,
): Brain {
  const p = { ...PROVIDERS[provider], ...(url ? { url: url.replace(/\/$/, '') } : {}) };
  return async ({ system, history, note }) => {
    const messages: Row[] = [
      {
        role: 'system',
        content: `${system}\n\nAnswer with one JSON object only, no other text, matching this schema:\n${JSON.stringify(DECISION_SCHEMA)}`,
      },
    ];
    for (const h of history) {
      const img = h.image && p.images ? await loadImage(h.image, f) : null;
      const text =
        h.text || (h.image ? '(the customer sent a photo you cannot see: ask what it shows)' : '…');
      messages.push({
        role: h.role,
        content: img
          ? [
              { type: 'text', text: h.text || '(photo)' },
              {
                type: 'image_url',
                image_url: { url: `data:${img.source.media_type};base64,${img.source.data}` },
              },
            ]
          : text,
      });
    }
    if (note)
      messages.push({
        role: 'user',
        content: `(System check, not the customer: your previous draft was not sent. ${note} Write a corrected answer.)`,
      });
    const res = await f(`${p.url}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(p.timeout ?? 15_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, max_tokens: 3000, temperature: 0.3 }),
    });
    if (!res.ok)
      throw Object.assign(new Error(`${provider} ${res.status}: ${(await res.text()).slice(0, 200)}`), {
        status: res.status,
      });
    return readJson(String(((await res.json()) as Row).choices?.[0]?.message?.content ?? ''));
  };
}
/** Smaller models wrap JSON in thoughts or code fences. */
export function readJson(s: string): Decision {
  const t = s.replace(/<think>[\s\S]*?<\/think>/g, ''),
    a = t.indexOf('{'),
    b = t.lastIndexOf('}');
  const d = a >= 0 && b > a ? JSON.parse(t.slice(a, b + 1)) : null;
  if (typeof d?.reply !== 'string') throw new Error('the model did not return a usable answer');
  return d;
}

/** Tries each in order. One that fails or hits its limit rests, and the next answers instead. */
export function chain(list: { name: string; brain: Brain }[], now = Date.now): Brain {
  const rest = new Map<string, number>();
  return async input => {
    const ready = list.filter(x => (rest.get(x.name) ?? 0) <= now());
    let last: unknown = new Error('no AI is configured');
    for (const x of ready.length ? ready : list) {
      try {
        return await x.brain(input);
      } catch (e: any) {
        last = e;
        console.warn(`${x.name} failed, trying the next:`, e.message);
        rest.set(
          x.name,
          now() + (e.status === 429 ? 60_000 : e.status === 401 || e.status === 403 ? 600_000 : 15_000),
        );
      }
    }
    throw last;
  };
}
/** AI_MODELS="gemini/<model>, groq/<model>, claude/<model>", each with its own <PROVIDER>_API_KEY. */
export function brainFromEnv(e: Record<string, string | undefined>): Brain | null {
  const key = (p: string) => (p === 'claude' ? e.ANTHROPIC_API_KEY : e[p.toUpperCase() + '_API_KEY']);
  const wanted = (e.AI_MODELS || (e.ANTHROPIC_API_KEY ? 'claude/' + (e.AI_MODEL || 'claude-haiku-5-5') : ''))
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const list = wanted.flatMap(name => {
    const i = name.indexOf('/'),
      p = name.slice(0, i),
      model = name.slice(i + 1),
      k = key(p);
    if (i < 1 || !model || (p !== 'claude' && !PROVIDERS[p]))
      throw new Error(
        `AI_MODELS: "${name}" is not valid. Use one of ${['claude', ...Object.keys(PROVIDERS)].join(', ')}, then / and the model name.`,
      );
    if (!k) {
      console.warn(`Skipping ${name}: no ${p === 'claude' ? 'ANTHROPIC' : p.toUpperCase()}_API_KEY.`);
      return [];
    }
    return [
      {
        name,
        brain:
          p === 'claude'
            ? claudeBrain(k, model)
            : openaiBrain(p, k, model, fetch, p === 'freellm' ? e.FREELLM_URL : undefined),
      },
    ];
  });
  if (list.length) console.log('AI order:', list.map(x => x.name).join(' > '));
  return list.length ? chain(list) : null;
}

/** Customers' photos sit on Meta's CDN; fetch only from there, and send the bytes on. */
async function loadImage(url: string, f: typeof fetch) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !/(^|\.)(fbsbx\.com|fbcdn\.net|cdninstagram\.com)$/.test(u.hostname))
      return null;
    const r = await f(u, { signal: AbortSignal.timeout(8000), redirect: 'error' });
    const type = r.headers.get('content-type')?.split(';')[0] ?? '';
    if (!r.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type)) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length > 4e6) return null;
    let s = '';
    for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192));
    return { type: 'image', source: { type: 'base64', media_type: type, data: btoa(s) } };
  } catch {
    return null;
  }
}

/** ---------- Rules only: lets the app run with no API key ---------- */
const norm = (s: string) =>
  latinDigits(s)
    .toLowerCase()
    .replace(/[ًٌٍَُِّْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
const GOV_ALIAS: Record<string, string> = {
  الموصل: 'نينوى',
  الناصريه: 'ذي قار',
  العماره: 'ميسان',
  الديوانيه: 'القادسية',
  الكوت: 'واسط',
  الحله: 'بابل',
  الرمادي: 'الأنبار',
  الفلوجه: 'الأنبار',
  السماوه: 'المثنى',
  تكريت: 'صلاح الدين',
  بعقوبه: 'ديالى',
};
export const demoBrain: Brain = async ({ history, ctx }) => {
  const { products, info, draft, faqs, customer, orders } = ctx as Row;
  const raw = history.at(-1)?.text ?? '',
    t = norm(raw),
    n = (x: number) => x.toLocaleString('en-US');
  const words = (s: string) =>
    norm(s)
      .split(/[\s،,.؟?!]+/)
      .filter(w => w.length > 2);
  const strip = (w: string) => w.replace(/^(وال|بال|لل|ال|و|ب|ل)/, '');
  const tw = t.split(/[\s،,.؟?!]+/).map(strip);
  const has = (...k: string[]) => k.some(x => t.includes(norm(x)));
  const found = products
    .map((p: Row) => ({
      p,
      s: [p.name, ...p.aliases].reduce(
        (m: number, a: string) => Math.max(m, words(a).filter(w => tw.includes(strip(w))).length),
        0,
      ),
    }))
    .filter((x: Row) => x.s)
    .sort((a: Row, b: Row) => b.s - a.s)[0]?.p;
  const gov =
    GOVS.find(([a, e]) => t.includes(strip(norm(a))) || t.includes(e.toLowerCase()))?.[0] ??
    Object.entries(GOV_ALIAS).find(([k]) => t.includes(strip(k)))?.[1] ??
    null;
  const phoneRaw = latinDigits(raw).match(/\+?[\d][\d\s-]{8,}\d/)?.[0];
  const phone = normPhone(phoneRaw);
  let o = draft
    ? structuredClone(draft)
    : {
        items: [],
        name: customer.name,
        phone: customer.phone,
        governorate: customer.governorate,
        address: customer.address,
        confirmed: false,
      };
  const d: Decision = {
    reply: '',
    interest: draft ? 70 : 25,
    interest_reason: draft ? 'يكمل تفاصيل الطلب' : 'يستفسر',
    unanswered: null,
    handoff: false,
    order: null,
  };
  const askedYes = /أأكد الطلب/.test(history.filter(h => h.role === 'assistant').at(-1)?.text ?? '');
  const wants =
    has('اريد', 'اطلب', 'احجز', 'اخذ', 'سجل', 'order', 'buy') || /^(اي|نعم|اوكي|تمام|اكيد|yes)/.test(t);
  if (found && (!o.items.length || !o.items.some((i: Row) => i.product_id === found.id)))
    o.items = [{ product_id: found.id, variant: null, qty: 1 }];
  const p = products.find((x: Row) => x.id === o.items[0]?.product_id);
  const v = p?.variants.find((x: string) => t.includes(norm(x))) ?? null;
  if (v) o.items[0].variant = v;
  if (gov) o.governorate = gov;
  if (phone) o.phone = phone;
  if (phone || gov) {
    const parts = raw
      .split(/[،,\n]/)
      .map(s => s.trim())
      .filter(s => s && !normPhone(s) && !/[؟?]/.test(s));
    if (phone && parts.length) {
      o.name ??= parts[0];
      const a = parts.slice(1).join('، ');
      if (a) o.address = a;
    }
  } else if (draft && o.phone && !o.address && !wants) o.address = raw.trim();
  d.order = o.items.length ? o : null;
  const fin = (r: string, i = d.interest, why = d.interest_reason) => ({
    ...d,
    reply: r,
    interest: i,
    interest_reason: why,
  });

  if (has('مدير', 'موظف', 'شخص حقيقي', 'شكوى', 'نصاب', 'زعلان', 'خربان'))
    return {
      ...fin('حقك علينا، حوّلت المحادثة لفريقنا وراح يرد عليك شخص منهم.', 20, 'يحتاج شخص من الفريق'),
      handoff: true,
    };
  if (has('بوت', 'روبوت', 'bot'))
    return fin('إي، آني المساعد الآلي للمتجر، والفريق يتابع وياي ويكدر يرد بأي وقت 🌷');
  if (has('صور', 'صوره', 'صورة', 'مكونات', 'نوتات', 'photo', 'pic', 'image', 'notes')) {
    const target = p?.images?.length ? p : products.find((x: Row) => x.images?.length);
    if (target)
      return {
        ...fin(`تدلل، هاي صور ${target.name} 🌷`),
        send_images: [target.id],
      };
  }
  const faq = faqs.find((f: Row) => {
    const w = words(f.question);
    return w.filter(x => tw.includes(strip(x))).length >= Math.max(1, Math.ceil(w.length * 0.5));
  });
  if (faq) return fin(faq.answer);
  if (has('خصم', 'تنزل', 'نزل', 'اخر سعر', 'غالي', 'discount'))
    return fin(
      info.offers
        ? `عدنا هسه هذا العرض: ${info.offers}. غير هذا الأسعار ثابتة. تحب أكمل لك الطلب؟`
        : `أسعارنا ثابتة${p ? `، و${p.name} سعره ${n(p.price)} دينار` : ''}. تحب أكمل لك الطلب؟`,
      55,
      'يتفاوض على السعر',
    );
  if (has('ترجيع', 'ارجع', 'استبدال', 'ابدل', 'return'))
    return info.returns
      ? fin(info.returns)
      : { ...fin('خليني أتأكد لك من الفريق وأرد عليك.'), unanswered: raw };
  if (has('ضمان', 'warranty'))
    return info.warranty
      ? fin(info.warranty)
      : { ...fin('خليني أتأكد لك من الفريق وأرد عليك.'), unanswered: raw };
  if (has('وين مكان', 'موقع', 'عنوانكم', 'address'))
    return info.address
      ? fin(info.address)
      : { ...fin('خليني أتأكد لك من الفريق وأرد عليك.'), unanswered: raw };
  if (has('دوام', 'مفتوح', 'hours'))
    return info.hours ? fin(info.hours) : { ...fin('خليني أتأكد لك من الفريق وأرد عليك.'), unanswered: raw };
  if (has('دفع', 'كاش', 'زين كاش', 'pay'))
    return info.payment
      ? fin(info.payment)
      : { ...fin('خليني أتأكد لك من الفريق وأرد عليك.'), unanswered: raw };

  if (p && (wants || draft || phone)) {
    if (p.stock === 0)
      return {
        ...fin(`${p.name} خلصان حالياً، أبلغ الفريق إذا تحب نخبرك أول ما يتوفر.`, 40, 'المنتج نافد'),
        order: null,
      };
    if (p.variants.length && !o.items[0].variant)
      return fin(`أكيد. أي واحد تحب: ${p.variants.join('، ')}؟`, 75, 'اختار المنتج');
    if (phoneRaw && !phone)
      return fin('الرقم مبين ناقص، دزلي رقم موبايل يبدي بـ 07 ويكون 11 رقم.', 80, 'يكمل بياناته');
    if (!o.name || !o.phone) return fin('حلو. حتى أسجل الطلب دزلي الاسم ورقم الموبايل.', 80, 'جاهز يطلب');
    if (!o.governorate) return fin('بأي محافظة التوصيل؟', 82, 'يكمل بياناته');
    const r = priceOrder(o, products, info);
    if (r.fee === undefined)
      return {
        ...fin(`خليني أتأكد لك من أجرة التوصيل لـ${o.governorate} وأرد عليك.`, 75, 'ينتظر أجرة التوصيل'),
        unanswered: `شكد أجرة التوصيل إلى ${o.governorate}؟`,
      };
    if (!o.address)
      return fin(
        `التوصيل لـ${o.governorate} بـ ${n(r.fee)}. دزلي العنوان بالتفصيل، المنطقة وأقرب نقطة دالة.`,
        85,
        'يكمل بياناته',
      );
    if (askedYes && wants) {
      d.order!.confirmed = true;
      return fin('تم، سجلت طلبك 🌷 المتجر يراجعه ويأكده وياك قريباً.', 95, 'أكد الطلب');
    }
    return fin(
      `طلبك: ${p.name}${o.items[0].variant ? ` (${o.items[0].variant})` : ''}، ${n(r.subtotal)} + توصيل ${n(r.fee)} = ${n(r.total!)} دينار. أأكد الطلب؟`,
      90,
      'ينتظر التأكيد',
    );
  }
  const bits: string[] = [];
  if (found)
    bits.push(
      found.stock === 0 ? `${found.name} خلصان حالياً` : `${found.name} سعره ${n(found.price)} دينار ومتوفر`,
    );
  if (gov) {
    const f = info.delivery?.[gov];
    if (f === undefined)
      return {
        ...fin(`${bits.length ? bits[0] + '. ' : ''}وأتأكد لك من التوصيل لـ${gov} وأرد عليك.`, 45),
        unanswered: `توصلون إلى ${gov}؟ وشكد الأجرة؟`,
      };
    bits.push(`نوصل لـ${gov} بـ ${n(f)} دينار`);
  } else if (has('توصيل', 'توصلون')) bits.push('بأي محافظة حتى أكلك أجرة التوصيل');
  if (bits.length)
    return fin(
      bits.join('، و') + (found && found.stock !== 0 ? '. تحب أسجل لك طلب؟' : '.'),
      found ? 55 : 35,
      found ? 'يسأل عن منتج محدد' : 'يسأل عن التوصيل',
    );
  if (has('شنو عدكم', 'منتجات', 'شعدكم', 'شنو اكو', 'products'))
    return fin(
      'من المتوفر عدنا: ' +
        products
          .filter((x: Row) => x.stock !== 0)
          .slice(0, 4)
          .map((x: Row) => `${x.name} بـ ${n(x.price)}`)
          .join('، ') +
        '. شنو يعجبك؟',
      35,
      'يتصفح المنتجات',
    );
  if (has('وين طلبي', 'وصل طلبي', 'طلبي') && orders.length)
    return fin(
      (
        {
          new: 'طلبك وصل للمتجر وينتظر المراجعة.',
          accepted: 'طلبك مؤكد وقيد التجهيز.',
          delivered: 'طلبك مسجل عدنا إنه تسلّم.',
        } as Row
      )[orders[0].status] ?? 'خليني أتأكد لك من الفريق.',
      30,
      'يتابع طلبه',
    );
  if (/^(هلو|هلا|السلام|مرحبا|شلونكم|hi|hello)/.test(t) && tw.length < 5)
    return fin('هلا بيك 🌷 شلون أكدر أساعدك؟', 20, 'بداية محادثة');
  if (has('شكرا', 'تسلم', 'thanks')) return fin('تدلل، بأي وقت 🌷');
  return { ...fin('سؤالك وصل. خليني أتأكد لك من الفريق وأرد عليك.', 30), unanswered: raw };
};
