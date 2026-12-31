import type { Store } from './store.js';
import { uid } from './store.js';
import type { Row } from './types.js';

/** A made-up shop, for local development and the preview. */
export async function seed(store: Store) {
  const now = Date.now(),
    H = 36e5,
    D = 24 * H,
    shop = uid(),
    user = uid();
  await store.insert('users', {
    id: user,
    email: 'demo@example.com',
    name: 'سارة',
    pass: '-',
    created_at: now,
  });
  await store.insert('shops', {
    id: shop,
    name: 'متجر نخلة',
    plan: 'growth',
    usage: 184,
    usage_period: new Date(now + 3 * H).toISOString().slice(0, 7),
    order_seq: 0,
    created_at: now - 60 * D,
    info: {
      about: 'ملابس وجنط وإكسسوارات نسائية ورجالية، توصيل لكل العراق.',
      address: 'بغداد، المنصور، شارع 14 رمضان',
      hours: 'يومياً من 10 الصبح لـ 10 بالليل، الجمعة عطلة',
      payment: 'الدفع نقداً عند الاستلام',
      returns: 'الاستبدال خلال 3 أيام إذا القطعة بحالتها الأصلية، بدون استرجاع نقدي.',
      offers: '',
      warranty: '',
      delivery_days: 'بغداد خلال يوم أو يومين، المحافظات خلال 3 أيام',
      delivery: {
        بغداد: 5000,
        البصرة: 7000,
        النجف: 7000,
        كربلاء: 7000,
        بابل: 7000,
        نينوى: 8000,
        كركوك: 8000,
        'ذي قار': 7000,
        ميسان: 7000,
        واسط: 7000,
        أربيل: 8000,
      },
    },
  });
  await store.insert('members', { id: uid(), shop_id: shop, user_id: user, role: 'owner', created_at: now });
  const P: Row = {};
  const products: [string, string, number, number | null, string[], string[], string, number?][] = [
    [
      'jacket',
      'جاكيت جينز',
      85000,
      7,
      ['جاكيت', 'jacket'],
      ['S', 'M', 'L'],
      'جينز سميك مبطن، قصة واسعة.',
      95000,
    ],
    [
      'bag',
      'جنطة جلد كتف',
      60000,
      3,
      ['جنطة', 'حقيبة', 'bag'],
      ['أسود', 'بني'],
      'جلد طبيعي، حزام قابل للتعديل.',
    ],
    ['watch', 'ساعة كلاسيك', 45000, 12, ['ساعة', 'watch'], [], 'سير جلد، مقاومة لرذاذ الماء.'],
    ['scarf', 'شال صوف', 25000, 0, ['شال', 'scarf'], [], 'صوف ناعم، 180 سم.'],
    ['dress', 'فستان سهرة', 120000, 2, ['فستان', 'dress'], ['S', 'M'], 'ساتان، طويل.'],
    [
      'shoes',
      'حذاء رياضي أبيض',
      70000,
      15,
      ['حذاء', 'بوتي', 'shoes'],
      ['40', '41', '42', '43'],
      'خفيف، نعل مطاط.',
    ],
  ];
  for (const [k, name, price, stock, aliases, variants, descr, compare_at] of products) {
    P[k] = { id: uid(), name, price };
    await store.insert('products', {
      ...P[k],
      shop_id: shop,
      stock,
      aliases,
      variants,
      descr,
      compare_at: compare_at ?? null,
      created_at: now - 50 * D,
    });
  }

  let num = 0;
  type M = ['c' | 'a' | 'o', string];
  async function chat(username: string, ago: number, msgs: M[], extra: Row = {}, who: Row = {}) {
    const cu = uid(),
      id = uid(),
      last = msgs.at(-1)!,
      t0 = now - ago;
    await store.insert('customers', {
      id: cu,
      shop_id: shop,
      ig_id: 'demo-' + username,
      username,
      ...who,
      created_at: t0,
    });
    await store.insert('conversations', {
      id,
      shop_id: shop,
      customer_id: cu,
      channel: 'demo',
      last_in_at: t0,
      last_at: t0,
      last_text: last[1],
      last_by: last[0] === 'c' ? 'customer' : last[0] === 'a' ? 'ai' : 'owner',
      created_at: t0,
      ...extra,
    });
    for (const [i, [s, text]] of msgs.entries())
      await store.insert('messages', {
        id: uid(),
        shop_id: shop,
        conversation_id: id,
        sender: s === 'c' ? 'customer' : s === 'a' ? 'ai' : 'owner',
        text,
        created_at: t0 - (msgs.length - 1 - i) * 45e3,
      });
    return { cu, id };
  }
  async function order(
    at: { cu?: string; id?: string },
    k: string,
    variant: string | null,
    qty: number,
    gov: string,
    fee: number,
    who: [string, string, string],
    status: string,
    ago: number,
  ) {
    const subtotal = P[k].price * qty;
    await store.insert('orders', {
      id: uid(),
      shop_id: shop,
      num: ++num,
      conversation_id: at.id ?? null,
      customer_id: at.cu ?? null,
      name: who[0],
      phone: who[1],
      governorate: gov,
      address: who[2],
      items: [{ product_id: P[k].id, name: P[k].name, variant, qty, price: P[k].price }],
      subtotal,
      delivery: fee,
      total: subtotal + fee,
      status,
      created_at: now - ago,
      decided_at: status === 'new' ? null : now - ago,
    });
  }
  // A month of history, varied but repeatable
  const keys = ['jacket', 'bag', 'watch', 'shoes', 'dress', 'watch', 'jacket'],
    govs: [string, number][] = [
      ['بغداد', 5000],
      ['بغداد', 5000],
      ['البصرة', 7000],
      ['بغداد', 5000],
      ['النجف', 7000],
      ['نينوى', 8000],
      ['كربلاء', 7000],
    ];
  const names = [
    'مريم جاسم',
    'علي حسن',
    'نور كاظم',
    'حسين عبد',
    'رنا سعد',
    'يوسف كريم',
    'هبة صالح',
    'مصطفى عادل',
  ];
  for (let i = 0; i < 34; i++) {
    const ago = (29 - i * 0.85) * D,
      nm = names[i % 8],
      [g, fee] = govs[(i * 3) % 7];
    const c = await chat(
      'customer_' + (i + 1),
      ago,
      [
        ['c', 'السلام عليكم، شكد السعر؟'],
        ['a', 'وعليكم السلام، هلا بيك 🌷 أي منتج يعجبك؟'],
      ],
      { interest: i % 3 ? 70 : 30, followed_up_at: 1 },
      { name: nm },
    );
    if (i % 4 !== 3)
      await order(
        c,
        keys[(i * 2) % 7],
        null,
        1,
        g,
        fee,
        [nm, '0770' + String(1000000 + i * 7919), 'قرب السوق الرئيسي'],
        i % 9 === 8 ? 'rejected' : i > 27 ? 'accepted' : 'delivered',
        ago - H,
      );
  }
  const zainab = await chat(
    'zainab.k',
    12 * 6e4,
    [
      ['c', 'هلو، هاي الجاكيت شكد سعرها؟ وتوصلون للبصرة؟'],
      ['a', 'هلا بيج 🌷 جاكيت جينز بـ 85,000 دينار، ونوصل للبصرة بـ 7,000. أي قياس تحبين: S، M، L؟'],
      ['c', 'M، زينب علي 07701234567 البصرة الجزائر قرب جامع الخضراء'],
      ['a', 'طلبج: جاكيت جينز (M)، 85,000 + توصيل 7,000 = 92,000 دينار. أأكد الطلب؟'],
      ['c', 'إي أكدي'],
      ['a', 'تم، سجلت طلبج 🌷 المتجر يراجعه ويأكده وياج قريباً.'],
    ],
    { interest: 95, interest_reason: 'أكدت الطلب' },
    { name: 'زينب علي', phone: '07701234567', governorate: 'البصرة', address: 'الجزائر، قرب جامع الخضراء' },
  );
  await order(
    zainab,
    'jacket',
    'M',
    1,
    'البصرة',
    7000,
    ['زينب علي', '07701234567', 'الجزائر، قرب جامع الخضراء'],
    'new',
    11 * 6e4,
  );
  const omar = await chat(
    'omar_90',
    38 * 6e4,
    [
      ['c', 'أريد ساعتين كلاسيك'],
      ['a', 'حلو. حتى أسجل الطلب دزلي الاسم ورقم الموبايل والعنوان.'],
      ['c', 'عمر فاضل، 07809876543، بغداد، زيونة شارع الربيعي'],
      ['a', 'طلبك: ساعة كلاسيك × 2، 90,000 + توصيل 5,000 = 95,000 دينار. أأكد الطلب؟'],
      ['c', 'تمام'],
      ['a', 'تم، سجلت طلبك 🌷 المتجر يراجعه ويأكده وياك قريباً.'],
    ],
    { interest: 95, interest_reason: 'أكد الطلب' },
    { name: 'عمر فاضل', phone: '07809876543', governorate: 'بغداد' },
  );
  await order(
    omar,
    'watch',
    null,
    2,
    'بغداد',
    5000,
    ['عمر فاضل', '07809876543', 'زيونة، شارع الربيعي'],
    'new',
    37 * 6e4,
  );
  await chat(
    'hussein.m',
    25 * 6e4,
    [
      ['c', 'طلبت حذاء قبل أسبوع ووصلني قياس غلط'],
      ['a', 'حقك علينا، حوّلت المحادثة لفريقنا وراح يرد عليك شخص منهم.'],
      ['c', 'يعني شوكت تردون؟'],
    ],
    { interest: 15, interest_reason: 'شكوى على قياس', need: 'handoff', ai_on: false, unread: true },
    { name: 'حسين مهدي' },
  );
  const noor = await chat(
    'noor_ahmed',
    55 * 6e4,
    [
      ['c', 'الجنطة الجلد عليها ضمان؟'],
      ['a', 'خليني أتأكد لج من الفريق وأرد عليج.'],
    ],
    { interest: 60, interest_reason: 'تسأل عن الضمان', need: 'question', unread: true },
    { name: 'نور أحمد' },
  );
  await store.insert('questions', {
    id: uid(),
    shop_id: shop,
    conversation_id: noor.id,
    question: 'هل الجنطة الجلد عليها ضمان؟',
    created_at: now - 55 * 6e4,
  });
  const saja = await chat(
    'saja.d',
    5 * H,
    [
      ['c', 'الجنطة البنية بعدها موجودة؟'],
      ['a', 'إي متوفرة، جنطة جلد كتف (بني) بـ 60,000 دينار. تحبين أسجل لج طلب؟'],
    ],
    {
      interest: 72,
      interest_reason: 'سألت عن لون محدد',
      followed_up_at: now,
      draft: {
        items: [{ product_id: P.bag.id, variant: 'بني', qty: 1 }],
        name: null,
        phone: null,
        governorate: null,
        address: null,
        confirmed: false,
      },
    },
  );
  await store.insert('followups', {
    id: uid(),
    shop_id: shop,
    conversation_id: saja.id,
    text: 'هلا بيج 🌷 بعدها الجنطة البنية متوفرة. تحبين أكمل لج الطلب؟',
    created_at: now - H,
  });
  for (const [question, answer] of [
    ['تغلفون هدايا؟', 'إي نغلف هدايا مجاناً، بس اكتب لنا بالطلب إنها هدية.'],
    ['المقاسات عادية لو صغيرة؟', 'مقاساتنا عادية، وإذا بين قياسين خذ الأكبر.'],
  ])
    await store.insert('questions', { id: uid(), shop_id: shop, question, answer, created_at: now - 9 * D });
  await store.insert('comment_rules', {
    id: uid(),
    shop_id: shop,
    keyword: 'السعر، شكد، بكم',
    reply: 'هلا بيك 🌷 شفنا تعليقك. أي منتج تحب نعرف لك سعره؟',
    hits: 41,
    created_at: now - 20 * D,
  });
  const others: [string, string, string, number, number, Row][] = [
    ['ساعات الرافدين', 'علي كريم', 'pro', 1120, 40, { paid_until: now + 18 * D }],
    ['بوتيك سما', 'سما فؤاد', 'trial', 31, 5, { wanted_plan: 'starter' }],
    ['عطور دجلة', 'مروان سالم', 'starter', 402, 33, { paid_until: now + 2 * D }],
    ['بيت الحذاء', 'حيدر جبار', 'trial', 50, 12, {}],
    ['ورد وهدايا', 'لينا أمير', 'growth', 655, 71, { paid_until: now + 25 * D, wanted_plan: null }],
  ];
  for (const [name, who, plan, used, age, extra] of others) {
    const s = uid(),
      u = uid(),
      p = plan === 'trial' ? 'trial' : new Date(now + 3 * H).toISOString().slice(0, 7);
    await store.insert('users', {
      id: u,
      email: `shop${others.findIndex(o => o[0] === name) + 1}@example.com`,
      name: who,
      pass: '-',
      created_at: now - age * D,
    });
    await store.insert('shops', {
      id: s,
      name,
      plan,
      usage: used,
      usage_period: p,
      created_at: now - age * D,
      ...extra,
    });
    await store.insert('members', {
      id: uid(),
      shop_id: s,
      user_id: u,
      role: 'owner',
      created_at: now - age * D,
    });
  }
  await store.update('shops', { id: shop }, { order_seq: num, paid_until: now + 21 * D });
  return user;
}
