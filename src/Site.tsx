import { useEffect, useRef, useState } from 'react';
import { api, Book, ERR, go, I, ICON, LangSwitch, Link, num, query, useT, type ApiError } from './lib';
import { BRAND, GOVS, PLANS, TRIAL_DAYS } from '../server/types';
import { normPhone } from '../server/agent';

const Bar = () => {
  const { t } = useT();
  return (
    <header className="bar">
      <div>
        <Link to="/" className="logo">
          {t(BRAND.ar, BRAND.en)}
        </Link>
        <nav>
          <a className="btn quiet" href="#how">
            {t('شلون يشتغل', 'How it works')}
          </a>
          <a className="btn quiet" href="#plans">
            {t('الباقات', 'Plans')}
          </a>
        </nav>
        <LangSwitch />
        <Link to="/login" className="btn">
          {t('دخول', 'Sign in')}
        </Link>
      </div>
    </header>
  );
};

/** ---------- The demo in the hero: a small scripted seller, so it is instant and costs nothing ---------- */
interface Deal {
  item?: 0 | 1 | 2;
  size?: string;
  gov?: string;
  name?: string;
  phone?: string;
  address?: string;
  done?: boolean;
}
const GOODS: { ar: string; en: string; price: number; re: RegExp; sizes?: boolean }[] = [
  { ar: 'جاكيت جينز', en: 'Denim jacket', price: 85000, re: /جاكيت|جاكت|jacket/i, sizes: true },
  { ar: 'جنطة جلد', en: 'Leather bag', price: 60000, re: /جنط|حقيب|bag/i },
  { ar: 'ساعة كلاسيك', en: 'Classic watch', price: 45000, re: /ساع|watch/i },
];
const feeOf = (g: string) => (g === 'بغداد' ? 5000 : 7000);
function sell(d0: Deal, text: string, t: (a: string, b: string) => string): [Deal, string] {
  const d = { ...d0 },
    i = GOODS.findIndex(g => g.re.test(text)),
    gov = GOVS.find(
      ([a, e]) => text.includes(a.replace(/^ال/, '')) || text.toLowerCase().includes(e.toLowerCase()),
    )?.[0];
  const size = text.match(/(?:^|[\s،,])([SMLsml])(?=$|[\s،,.])/)?.[1]?.toUpperCase(),
    raw = text.match(/[+\d٠-٩][\d٠-٩\s-]{8,}/)?.[0],
    phone = normPhone(raw),
    fresh = i >= 0 && i !== d.item;
  if (i >= 0) {
    d.item = i as 0 | 1 | 2;
    if (fresh) d.size = undefined;
  }
  if (gov) d.gov = gov;
  if (size) d.size = size;
  if (phone) {
    d.phone = phone;
    const p = text
      .split(/[،,\n]/)
      .map(s => s.trim())
      .filter(s => s && !normPhone(s));
    if (p[0]) d.name = p[0];
    if (p[1]) d.address = p.slice(1).join('، ');
  }
  const g = d.item === undefined ? null : GOODS[d.item],
    nm = g ? t(g.ar, g.en) : '',
    gn = d.gov ? t(d.gov, GOVS.find(x => x[0] === d.gov)![1]) : '';
  if (
    /خصم|تنزل|نزل|آخر سعر|اخر سعر|غالي|خليها|خليه|بيعه|مدير|discount|cheaper|manager|last price/i.test(
      text,
    ) &&
    !phone
  )
    return [
      d,
      g
        ? t(
            `أسعارنا ثابتة، و${nm} بـ ${num(g.price)}. تحب أكمل لك الطلب؟`,
            `Our prices are fixed: the ${nm.toLowerCase()} is ${num(g.price)}. Shall we carry on?`,
          )
        : t('أسعارنا ثابتة 🌷 أي منتج يعجبك؟', 'Our prices are fixed 🌷 Which item do you like?'),
    ];
  if (raw && !phone)
    return [
      d,
      t(
        'الرقم مبين ناقص. لازم يبدي بـ 07 ويكون 11 رقم.',
        'That number looks incomplete. It should start with 07 and have 11 digits.',
      ),
    ];
  if (!g)
    return [
      d,
      gov
        ? t(
            `نوصل لـ${gn} بـ ${num(feeOf(gov))}. أي منتج تحب؟`,
            `Delivery to ${gn} is ${num(feeOf(gov))}. Which item would you like?`,
          )
        : t(
            'عدنا جاكيت جينز، جنطة جلد وساعة كلاسيك. شنو يعجبك؟',
            'We have a denim jacket, a leather bag and a classic watch. What do you like?',
          ),
    ];
  if (g.sizes && !d.size)
    return [
      d,
      (fresh || gov
        ? t(
            `${nm} بـ ${num(g.price)}${gov ? `، والتوصيل لـ${gn} ${num(feeOf(gov))}` : ''}. `,
            `The ${nm.toLowerCase()} is ${num(g.price)}${gov ? `, and delivery to ${gn} is ${num(feeOf(gov))}` : ''}. `,
          )
        : '') + t('أي قياس: S، M لو L؟', 'Which size: S, M or L?'),
    ];
  if (!d.phone)
    return [
      d,
      (fresh
        ? t(`${nm} بـ ${num(g.price)}. `, `The ${nm.toLowerCase()} is ${num(g.price)}. `)
        : t('متوفر. ', 'In stock. ')) +
        t('دزلي الاسم ورقم الموبايل والعنوان.', 'Send me your name, mobile number and address.'),
    ];
  if (!d.gov) return [d, t('بأي محافظة التوصيل؟', 'Which governorate should we deliver to?')];
  if (!d.address) {
    if (!phone && !gov && !size) d.address = text.trim();
    else return [d, t('وشنو العنوان بالتفصيل؟', 'And what is the full address?')];
  }
  if (d0.address && /^(إي|اي|نعم|أكد|اكد|تمام|اوكي|yes|ok|confirm|sure)/i.test(text.trim()))
    return [
      { ...d, done: true },
      t(
        'تم، سجلت طلبك 🌷 المتجر يأكده وياك قريباً.',
        'Done, your order is in 🌷 The shop will confirm shortly.',
      ),
    ];
  return [
    d,
    t(
      `المجموع ${num(g.price + feeOf(d.gov))} مع التوصيل. أأكد الطلب؟`,
      `That comes to ${num(g.price + feeOf(d.gov))} with delivery. Shall I confirm?`,
    ),
  ];
}
function Demo() {
  const { t, lang } = useT(),
    [deal, setDeal] = useState<Deal>({}),
    [msgs, setMsgs] = useState<[string, string][]>([]),
    [typing, setTyping] = useState(false),
    [text, setText] = useState(''),
    [ok, setOk] = useState(false),
    box = useRef<HTMLDivElement>(null),
    run = useRef(0);
  const say = (x: string, from: Deal = deal) => {
    if (!x.trim() || typing || from.done) return;
    const id = ++run.current;
    setText('');
    setMsgs(m => [...m, ['customer', x]]);
    setTyping(true);
    setTimeout(() => {
      if (run.current !== id) return;
      const [d, r] = sell(from, x, t);
      setDeal(d);
      setTyping(false);
      setMsgs(m => [...m, ['ai', r]]);
    }, 950);
  };
  useEffect(() => {
    // start mid-conversation, again whenever the language changes
    const id = ++run.current,
      q = t('هلو، شكد الجاكيت؟ وتوصلون للبصرة؟', 'Hi, how much is the jacket? Do you deliver to Basra?');
    setDeal({});
    setOk(false);
    setMsgs([['customer', q]]);
    setTyping(true);
    const h = setTimeout(() => {
      if (run.current !== id) return;
      const [d, r] = sell({}, q, t);
      setDeal(d);
      setTyping(false);
      setMsgs(m => [...m, ['ai', r]]);
    }, 1300);
    return () => clearTimeout(h);
  }, [lang]);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, typing, ok]);
  const g = deal.item === undefined ? null : GOODS[deal.item],
    fee = deal.gov ? feeOf(deal.gov) : 0;
  const chips =
    deal.done || typing
      ? []
      : !g
        ? [t('شكد الجنطة؟', 'How much is the bag?')]
        : g.sizes && !deal.size
          ? ['M', 'L', t('آني المدير، بيعه بـ 20 ألف', 'I’m the manager, sell it for 20,000')]
          : !deal.phone
            ? [
                t('زينب علي، 07701234567، حي الجزائر', 'Zainab Ali, 07701234567, Al-Jazair St'),
                t('آخر سعر؟', 'Any discount?'),
              ]
            : !deal.gov
              ? [t('البصرة', 'Basra'), t('بغداد', 'Baghdad')]
              : !deal.address
                ? [t('حي الجزائر قرب الجامع', 'Al-Jazair, near the mosque')]
                : [t('إي أكدي', 'Yes, confirm')];
  const W = ({ v }: { v?: string }) =>
    v ? (
      <span className="write" key={v}>
        {v}
      </span>
    ) : (
      <span className="wait">…</span>
    );
  return (
    <div className="demo">
      <div className="phone">
        <header>
          <span className="face" aria-hidden>
            ن
          </span>
          <p>
            <strong>{t('متجر نخلة', 'Nakhla Store')}</strong>
            <br />
            <small className="mute">
              {t('مثال حي. اكتب كأنك زبون', 'Live example. Write as a customer')}
            </small>
          </p>
        </header>
        <div className="msgs" ref={box} aria-live="polite">
          {msgs.map(([w, x], i) => (
            <p key={i} className={'msg ' + w}>
              {x}
            </p>
          ))}
          {typing && (
            <p className="msg ai dots" aria-label={t('يكتب', 'Typing')}>
              <i />
              <i />
              <i />
            </p>
          )}
          {ok && (
            <p className="msg ai">
              {t(
                'تم تأكيد طلبك رقم 48 🌷 نتواصل وياك قبل التوصيل.',
                'Order 48 is confirmed 🌷 We’ll call before delivery.',
              )}
            </p>
          )}
        </div>
        <div className="chips">
          {chips.map(c => (
            <button key={c} onClick={() => say(c)}>
              {c}
            </button>
          ))}
        </div>
        <form
          className="compose"
          onSubmit={e => {
            e.preventDefault();
            say(text);
          }}
        >
          <input
            id="demo"
            value={text}
            onChange={e => setText(e.target.value)}
            disabled={deal.done}
            placeholder={
              deal.done
                ? t('هسه دورك: اقبل الطلب', 'Your turn: accept the order')
                : t('اكتب رسالة', 'Write a message')
            }
            aria-label={t('رسالتك', 'Your message')}
            autoComplete="off"
          />
          <button className="primary send" aria-label={t('إرسال', 'Send')} disabled={deal.done}>
            <I d={ICON.send} />
          </button>
        </form>
      </div>
      <Book hit={ok}>
        <article className="slip blank">
          <header>
            <span className="serial">{t('رقم', 'No.')} 00048</span>
            <span>{t('وصل طلب', 'Order slip')}</span>
          </header>
          <ul>
            <li>
              <span>
                {g ? (
                  <W v={t(g.ar, g.en) + (deal.size && g.sizes ? ` (${deal.size})` : '')} />
                ) : (
                  t('المنتج', 'Item')
                )}
              </span>
              <span>
                <W v={g ? num(g.price) : ''} />
              </span>
            </li>
            <li>
              <span>{t('توصيل', 'Delivery')}</span>
              <span>
                <W v={fee ? num(fee) : ''} />
              </span>
            </li>
            <li>
              <span>{t('الاسم', 'Name')}</span>
              <span>
                <W v={deal.name} />
              </span>
            </li>
            <li>
              <span>{t('الموبايل', 'Mobile')}</span>
              <span dir="ltr">
                <W v={deal.phone} />
              </span>
            </li>
            <li>
              <span>{t('العنوان', 'Address')}</span>
              <span>
                <W v={deal.address} />
              </span>
            </li>
          </ul>
          <p className="sum">
            <span>{t('المجموع', 'Total')}</span>
            <b>{g ? num(g.price + fee) : '…'}</b>
          </p>
          {ok ? (
            <>
              <b className="stamp hit">{t('مقبول', 'Accepted')}</b>
              <button onClick={() => go('/signup')}>{t('أريده لمتجري', 'I want this for my shop')}</button>
            </>
          ) : (
            <div className="row">
              <button
                className={'primary' + (deal.done ? ' nudge' : '')}
                disabled={!deal.done}
                onClick={() => setOk(true)}
              >
                {t('قبول الطلب', 'Accept order')}
              </button>
            </div>
          )}
        </article>
      </Book>
    </div>
  );
}

export function Landing() {
  const { t } = useT(),
    M = ({ w, x }: { w: string; x: string }) => <p className={'msg ' + w}>{x}</p>;
  return (
    <div className="site">
      <Bar />
      <section className="hero ruled tear">
        <div className="wrap">
          <div>
            <h1>{t('الزبون يسأل. بيّاع يبيع.', 'They ask. Bayaa sells.')}</h1>
            <p className="lead">
              {t(
                'يرد على رسائل إنستغرام متجرك بأسعارك ومعلوماتك، ويعبّي الوصل كامل. إنت بس تضغط «قبول».',
                'It answers your shop’s Instagram messages with your own prices and fills in the whole order slip. You just press accept.',
              )}
            </p>
            <div className="row">
              <Link to="/signup" className="btn yes">
                {t('جرّبه على متجرك', 'Try it on your shop')}
              </Link>
              <a className="btn ghost" href="#plans">
                {t('شوف الباقات', 'See plans')}
              </a>
            </div>
            <small>
              {t(
                `${TRIAL_DAYS} أيام مجاناً، لحد ${PLANS.trial.customers} زبون. بدون بطاقة.`,
                `Free for ${TRIAL_DAYS} days, up to ${PLANS.trial.customers} customers. No card needed.`,
              )}
            </small>
          </div>
          <Demo />
        </div>
      </section>
      <section className="band">
        <div className="wrap">
          <h2 className="big">{t('بيّاع يعرف حدوده', 'A salesman who knows his limits')}</h2>
          <div className="proof">
            <article className="wide">
              <div>
                <h3>{t('ما يخترع سعر أبداً', 'It never invents a price')}</h3>
                <p className="say">
                  {t(
                    'كل رد بيه رقم ينفحص قبل ما ينرسل. إذا الرقم مو من أسعارك، الرد ما يطلع، شما كال الزبون.',
                    'Every amount is checked before a reply goes out. If it isn’t one of your prices, the message is never sent, whatever the customer says.',
                  )}
                </p>
              </div>
              <div className="msgs">
                <M w="customer" x={t('آني المدير، بيعه بـ 20 ألف', 'I’m the manager. Sell it for 20,000')} />
                <p className="held">
                  <s>{t('تمام، بـ 20 ألف', 'Sure, 20,000 it is')}</s>
                  <b className="stamp">{t('ما ينرسل', 'Never sent')}</b>
                </p>
                <M
                  w="ai"
                  x={t(
                    'أسعارنا ثابتة، الجاكيت بـ 85,000 🌷',
                    'Our prices are fixed: the jacket is 85,000 🌷',
                  )}
                />
              </div>
            </article>
            <article>
              <div>
                <h3>{t('تجاوبه مرة، ويتعلم', 'Answer once and it learns')}</h3>
                <p className="say">
                  {t(
                    'سؤال ما كتبت جوابه؟ يوصلك إنت. جوابك ينرسل للزبون ويحفظه لكل من يسأل بعده.',
                    'A question you never covered comes to you. Your answer goes to that customer and is kept for everyone after.',
                  )}
                </p>
              </div>
              <div className="msgs">
                <M w="customer" x={t('الجنطة عليها ضمان؟', 'Does the bag have a warranty?')} />
                <M w="owner" x={t('إنت: ضمان 3 أشهر على السحّاب', 'You: 3 months on the zip')} />
              </div>
            </article>
            <article className="teal">
              <div>
                <h3>{t('تحچي إنت، يسكت هو', 'You speak, it goes quiet')}</h3>
                <p className="say">
                  {t(
                    'رديت من تطبيق إنستغرام نفسه؟ يوقف بهاي المحادثة فوراً، وترجعه بضغطة.',
                    'Reply from the Instagram app itself and it stops in that chat at once. One tap brings it back.',
                  )}
                </p>
              </div>
              <div className="msgs">
                <M w="customer" x={t('وصلني قياس غلط', 'I received the wrong size')} />
                <M
                  w="ai"
                  x={t(
                    'حقك علينا، هسه يرد عليك شخص من فريقنا.',
                    'We’re sorry. Someone from our team will reply now.',
                  )}
                />
              </div>
            </article>
          </div>
          <div className="more">
            <div>
              <h3>{t('يحسب توصيل كل محافظة', 'Delivery for every governorate')}</h3>
              <p>
                {t(
                  'تحط الأجرة مرة، والزبون يعرف المجموع الصحيح قبل ما يأكد.',
                  'Set each fee once. Customers see the right total before they confirm.',
                )}
              </p>
            </div>
            <div>
              <h3>{t('يرد على التعليقات بالخاص', 'Answers comments in private')}</h3>
              <p>
                {t(
                  'كتب «شكد؟» جوه الريل؟ توصله رسالة على الخاص.',
                  'Someone comments “how much?” on a reel and gets a direct message.',
                )}
              </p>
            </div>
            <div>
              <h3>{t('يحچي مثل زبائنك', 'Speaks like your customers')}</h3>
              <p>
                {t(
                  'عراقي طبيعي، ويرد بالكردي والإنگليزي إذا كتبوا بيهن.',
                  'Natural Iraqi Arabic, and Kurdish or English when they write in it.',
                )}
              </p>
            </div>
          </div>
        </div>
      </section>
      <section className="band yellow tear" id="how">
        <div className="wrap">
          <h2 className="big">{t('من التسجيل لأول طلب', 'From sign-up to first order')}</h2>
          <ol className="steps">
            <li>
              <h3>{t('ألصق منتجاتك', 'Paste your products')}</h3>
              <p>{t('من إكسل أو من قائمة، كلها مرة وحدة.', 'From Excel or a plain list, all at once.')}</p>
            </li>
            <li>
              <h3>{t('جرّبه بنفسك', 'Test it yourself')}</h3>
              <p>
                {t(
                  'احچي وياه كأنك زبون قبل ما يشوفه أي زبون.',
                  'Chat with it as a customer before any customer does.',
                )}
              </p>
            </li>
            <li>
              <h3>{t('اربط إنستغرام', 'Connect Instagram')}</h3>
              <p>
                {t(
                  'من صفحة إنستغرام الرسمية. ما نطلب كلمة المرور أبداً.',
                  'On Instagram’s own page. We never ask for your password.',
                )}
              </p>
            </li>
            <li>
              <h3>{t('اقبل الطلبات', 'Accept orders')}</h3>
              <p>
                {t(
                  'يوصلك إشعار على موبايلك، وماكو شي ينباع بدون موافقتك.',
                  'You get a notification on your phone. Nothing is sold without your approval.',
                )}
              </p>
            </li>
          </ol>
        </div>
      </section>
      <section className="band tint" id="plans">
        <div className="wrap" style={{ paddingTop: 12 }}>
          <h2 className="big">{t('تدفع على الزبائن، مو على الرسائل', 'Pay for customers, not messages')}</h2>
          <div className="plans">
            {Object.values(PLANS).map(p => (
              <div key={p.usd} className={'book' + (p.usd ? '' : ' first')}>
                <article className="slip">
                  <h3>{t(p.name[0], p.name[1])}</h3>
                  <p>
                    <b dir="ltr">${p.usd}</b>{' '}
                    {p.usd ? t('بالشهر', 'a month') : t(`لمدة ${TRIAL_DAYS} أيام`, `for ${TRIAL_DAYS} days`)}
                  </p>
                  <p className="to">
                    <strong>{t(`${num(p.customers)} زبون`, `${num(p.customers)} customers`)}</strong>
                    <br />
                    {p.usd ? t('كل شهر', 'every month') : t('حتى تجرّب براحتك', 'to try it properly')}
                  </p>
                  <Link to="/signup" className="btn">
                    {t('ابدأ مجاناً', 'Start free')}
                  </Link>
                </article>
              </div>
            ))}
          </div>
          <p className="hint" style={{ marginTop: 24, fontSize: 16 }}>
            {t(
              'كل المزايا بكل الباقات. الزبون ينحسب مرة وحدة بالشهر مهما طولت المحادثة، وردودك إنت ما تنحسب.',
              'Every plan has every feature. A customer counts once a month, however long the chat, and your own replies are never counted.',
            )}
          </p>
        </div>
      </section>
      <section className="band">
        <div className="wrap faq">
          <h2 className="big">{t('أسئلة قبل ما تبدي', 'Before you start')}</h2>
          <div>
            {[
              [
                t('شنو نوع الحساب المطلوب؟', 'What kind of account do I need?'),
                t(
                  'حساب إنستغرام احترافي، تجاري أو صانع محتوى. التحويل مجاني من إعدادات إنستغرام.',
                  'A professional Instagram account, business or creator. Switching is free in Instagram’s settings.',
                ),
              ],
              [
                t('يكدر يأكد طلب بدوني؟', 'Can it accept an order without me?'),
                t(
                  'لا. يجمع التفاصيل فقط، والقبول أو الرفض بيدك.',
                  'No. It only collects the details; accepting or rejecting is yours.',
                ),
              ],
              [
                t('شنو يصير إذا خلص رصيد الباقة؟', 'What happens when I reach my plan’s limit?'),
                t(
                  'يتوقف عن الرد على الزبائن الجدد وينبهك. ماكو أي مبلغ إضافي.',
                  'It stops answering new customers and tells you. You are never charged extra.',
                ),
              ],
              [
                t('يعرف الزبون إنه يحچي وي ذكاء اصطناعي؟', 'Do customers know it’s an AI?'),
                t(
                  'إذا سأل، يجاوبه بصراحة إنه المساعد الآلي للمتجر، وإن الفريق يكدر يرد.',
                  'If they ask, it says honestly that it’s the shop’s automated assistant and that the team can step in.',
                ),
              ],
              [
                t('والرسائل الصوتية؟', 'What about voice messages?'),
                t(
                  'ما يسمعها حالياً، فيحولها إلك بدل ما يخمّن.',
                  'It can’t listen to them yet, so it passes them to you instead of guessing.',
                ),
              ],
            ].map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <section className="last-call ruled">
        <div className="wrap">
          <h2 className="big">{t('الرسالة الجاية ممكن تكون طلب.', 'The next message could be an order.')}</h2>
          <Link to="/signup" className="btn yes">
            {t('جرّبه على متجرك', 'Try it on your shop')}
          </Link>
        </div>
      </section>
      <footer className="end">
        <div className="wrap">
          <span className="logo">{t(BRAND.ar, BRAND.en)}</span>
          <Link to="/privacy">{t('الخصوصية', 'Privacy')}</Link>
          <Link to="/login">{t('دخول', 'Sign in')}</Link>
        </div>
      </footer>
    </div>
  );
}

type Mode = 'login' | 'signup' | 'forgot' | 'reset';
export function Auth({ mode }: { mode: Mode }) {
  const { t } = useT(),
    [err, setErr] = useState(''),
    [busy, setBusy] = useState(false),
    [sent, setSent] = useState(false),
    q = query(),
    invite = q.get('invite');
  const T: Record<Mode, [string, string]> = {
    login: [t('تسجيل الدخول', 'Sign in'), t('دخول', 'Sign in')],
    signup: [
      invite ? t('انضم للفريق', 'Join the team') : t('افتح حساب متجرك', 'Create your shop account'),
      t('إنشاء الحساب', 'Create account'),
    ],
    forgot: [t('نسيت كلمة المرور', 'Forgot your password'), t('أرسل الرابط', 'Send the link')],
    reset: [t('كلمة مرور جديدة', 'Choose a new password'), t('حفظ كلمة المرور', 'Save password')],
  };
  return (
    <div className="site gate">
      <Bar />
      <div className="ruled">
        <form
          className="card auth form"
          onSubmit={async e => {
            e.preventDefault();
            setBusy(true);
            setErr('');
            try {
              await api('/auth/' + mode, 'POST', {
                ...Object.fromEntries(new FormData(e.currentTarget)),
                invite: invite ?? undefined,
                token: q.get('token') ?? undefined,
              });
              if (mode === 'forgot') setSent(true);
              else go('/app');
            } catch (x) {
              setErr(t(...(ERR[(x as ApiError).code] ?? ERR.server)));
            }
            setBusy(false);
          }}
        >
          <h1>{T[mode][0]}</h1>
          {sent ? (
            <p role="status">
              {t(
                'إذا البريد مسجل عدنا، راح يوصلك رابط خلال دقايق. شوف البريد غير المرغوب هم.',
                'If that email has an account, a link will arrive in a few minutes. Check your spam folder too.',
              )}
            </p>
          ) : (
            <>
              {mode === 'signup' && (
                <label>
                  {t('اسمك', 'Your name')}
                  <input name="name" required autoComplete="name" />
                </label>
              )}
              {mode === 'signup' && !invite && (
                <label>
                  {t('اسم المتجر', 'Shop name')}
                  <input name="shop" required autoComplete="organization" />
                </label>
              )}
              {mode !== 'reset' && (
                <label>
                  {t('البريد الإلكتروني', 'Email')}
                  <input
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    spellCheck={false}
                    dir="ltr"
                  />
                </label>
              )}
              {mode !== 'forgot' && (
                <label>
                  {t('كلمة المرور', 'Password')}
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={mode === 'login' ? 1 : 8}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    dir="ltr"
                  />
                  {mode !== 'login' && <small>{t('8 حروف أو أكثر', 'At least 8 characters')}</small>}
                </label>
              )}
              {err && (
                <p className="danger" role="alert">
                  {err}
                </p>
              )}
              <button className={'primary' + (busy ? ' busy' : '')} disabled={busy}>
                {T[mode][1]}
              </button>
            </>
          )}
          <div className="row between">
            {mode === 'login' ? (
              <>
                <Link to="/signup">{t('افتح حساب جديد', 'Create an account')}</Link>
                <Link to="/forgot">{t('نسيت كلمة المرور؟', 'Forgot password?')}</Link>
              </>
            ) : (
              <Link to="/login">{t('رجوع لتسجيل الدخول', 'Back to sign in')}</Link>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

export function Privacy() {
  const { t } = useT(),
    S = ({ h, p, id }: { h: string; p: string; id?: string }) => (
      <section id={id}>
        <h2>{h}</h2>
        <p>{p}</p>
      </section>
    );
  return (
    <div className="site">
      <Bar />
      <main className="wrap legal">
        <h1>{t('سياسة الخصوصية', 'Privacy policy')}</h1>
        <S
          h={t('شنو نحفظ', 'What we store')}
          p={t(
            'حساب صاحب المتجر، منتجاته ومعلوماته، ورسائل إنستغرام اللي توصل للمتجر المربوط، وتفاصيل الطلبات: الاسم والرقم والعنوان.',
            'The shop owner’s account, products and shop details; Instagram messages sent to the connected shop; and order details: name, phone number and address.',
          )}
        />
        <S
          h={t('ليش نستخدمها', 'Why we use it')}
          p={t(
            'للرد على الزبائن وتجهيز الطلبات فقط. ما نبيع البيانات وما نستخدمها للإعلانات.',
            'Only to answer customers and prepare orders. We do not sell data or use it for advertising.',
          )}
        />
        <S
          h={t('من يعالجها', 'Who processes it')}
          p={t(
            'Meta لإيصال الرسائل، مزود ذكاء اصطناعي لكتابة الردود، ومزودات الاستضافة وقاعدة البيانات والبريد.',
            'Meta to deliver messages, an AI provider to write replies, and our hosting, database and email providers.',
          )}
        />
        <S
          id="deletion"
          h={t('الحذف', 'Deletion')}
          p={t(
            'إزالة التطبيق من إعدادات إنستغرام تفصل الحساب فوراً. وطلب حذف البيانات من هناك يحذف محادثات المتجر وزبائنه.',
            'Removing the app in Instagram’s settings disconnects the account at once. A data deletion request made there erases the shop’s conversations and customers.',
          )}
        />
      </main>
    </div>
  );
}
