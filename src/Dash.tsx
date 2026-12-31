import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, Btn, Dialog, Empty, getTheme, go, I, ICON, LangSwitch, Link, Loading, Me, Money, num, query, Remove, setTheme, Slip, Switch, useAct, useAgo, useData, useMe, usePath, useT, useToast, type Theme } from './lib';
import { BRAND, GOVS, PLANS, type Plan, type Row } from '../server/types';

function usageText(u: Row, t: (a: string, b: string) => string) {
  if (u.over) return t('الاشتراك منتهي. الرد الآلي متوقف.', 'Your plan has ended. Replies are paused.');
  const d = u.ends_at ? Math.ceil((u.ends_at - Date.now()) / 864e5) : null;
  return t(`${num(u.used)} من ${num(u.max)} زبون`, `${num(u.used)} of ${num(u.max)} customers`) + (d !== null && d <= 10 ? t(`، باقي ${d} يوم`, `, ${d} ${d === 1 ? 'day' : 'days'} left`) : '');
}
const NAV: [string, string, string, string][] = [
  ['/app', 'اليوم', 'Today', 'M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z'],
  ['/app/inbox', 'الرسائل', 'Inbox', 'M4 5h16v11H9l-5 4z'],
  ['/app/orders', 'الطلبات', 'Orders', 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h4'],
  ['/app/products', 'المنتجات', 'Products', 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8'],
  ['/app/brain', 'معلوماتي', 'Knowledge', 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 8h6M9 12h6'],
  ['/app/insights', 'الأرقام', 'Insights', 'M5 20V11M12 20V4M19 20v-6'],
  ['/app/settings', 'الإعدادات', 'Settings', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4'],
];
const who = (c: Row | null, t: (a: string, b: string) => string) => c?.name || (c?.username ? '@' + c.username : c?.ig_id === 'test' ? t('تجربتك', 'Your test') : t('زبون', 'Customer'));

export function Dash() {
  const path = usePath(), { t } = useT(), { data: me, error, load } = useData<Row>('/me', 20000), today = useData<Row>(me ? '/today' : null, 8000), act = useAct();
  useEffect(() => { if (error === 'auth') go('/login'); }, [error]);
  const waiting = today.data ? today.data.orders.length + today.data.needs.length + today.data.questions.length : 0;
  useEffect(() => { document.title = (waiting ? `(${waiting}) ` : '') + t(BRAND.ar, BRAND.en); }, [waiting, t]);
  if (!me) return <Loading error={error === 'auth' ? '' : error} />;
  const d = today.data, needs = waiting;
  const ai = <Switch on={me.shop.ai_on} label={me.shop.ai_on ? t('الرد الآلي شغال', 'AI is on') : t('الرد الآلي متوقف', 'AI is off')} set={async v => { await act(() => api('/shop', 'PATCH', { ai_on: v })); void load(); }} />;
  const page = path.replace(/^\/app\/?/, '').split('/');
  return <Me.Provider value={{ me, reload: () => { void load(); void today.load(); } }}><div className="topbar"><Link to="/app" className="logo">{t(BRAND.ar, BRAND.en)}</Link>{ai}<LangSwitch /></div>
    <div className="app"><aside className="side"><Link to="/app" className="logo">{t(BRAND.ar, BRAND.en)}</Link><p className="shop">{me.shop.name}</p>
      <nav>{[...NAV, ...(me.admin ? [['/app/admin', 'الإدارة', 'Admin', 'M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.800-1.200-8-4.500-8-9V6zM9 12l2 2 4-4'] as (typeof NAV)[number]] : [])].map(([to, ar, en, d_]) => <Link key={to} to={to} className={to === '/app/admin' ? 'adm' : undefined} aria-current={(to === '/app' ? path === '/app' || path === '/app/' : path.startsWith(to)) ? 'page' : undefined}><I d={d_} />{t(ar, en)}{to === '/app' && needs > 0 && <span className="count">{needs}</span>}</Link>)}</nav>
      <div className="foot">{ai}<div>{usageText(me.usage, t)}<div className="meter" style={{ marginTop: 6 }}><i style={{ width: Math.min(100, 100 * me.usage.used / me.usage.max) + '%' }} /></div></div></div></aside>
      <main className="main">{me.usage.over && page[0] !== 'settings' && <div className="banner" role="alert"><strong>{t('انتهى اشتراكك، والزبائن ينتظرون ردك إنت.', 'Your plan has ended, so customers are waiting for you.')}</strong><Link to="/app/settings" className="btn primary">{t('اختار باقة', 'Choose a plan')}</Link></div>}{page[0] === 'admin' && me.admin ? <Admin /> : page[0] === 'inbox' ? <Inbox id={page[1]} /> : page[0] === 'orders' ? <Orders /> : page[0] === 'products' ? <Products /> : page[0] === 'brain' ? <Brain /> : page[0] === 'insights' ? <Insights /> : page[0] === 'settings' ? <Settings /> : page[0] === 'try' ? <TryIt /> : <Today data={d} error={today.error} />}</main></div></Me.Provider>;
}
const Head = ({ title, children }: { title: string; children?: ReactNode }) => <header><h1>{title}</h1>{children && <div className="row">{children}</div>}</header>;

/** ---------- Today: only what needs a decision ---------- */
const copyText = (o: Row) => `طلب ${o.num}\n${o.items.map((i: Row) => `${i.name}${i.variant ? ` (${i.variant})` : ''} × ${i.qty}`).join('\n')}\nالمبلغ: ${num(o.total)} د.ع\n${o.name} ${o.phone}\n${o.governorate}، ${o.address}`;
/** An order you can act on. Accepting stamps it, then it tears off the pad. */
function OrderSlip({ o, done, chat }: { o: Row; done: () => void; chat?: boolean }) {
  const { t } = useT(), act = useAct(), toast = useToast(), [no, setNo] = useState(false), [note, setNote] = useState(''), [hit, setHit] = useState(''), [gone, setGone] = useState(false);
  const move = async (status: string, msg: string) => {
    if (!(await act(async () => { const r = await api(`/orders/${o.id}/move`, 'POST', { status, note }); if (!r.told) toast(t('تغيّر الطلب، بس الرسالة ما وصلت للزبون. اتصل بيه.', 'The order changed, but the message didn’t reach the customer. Please call them.'), true); else toast(msg); }))) return done();
    setHit(status); setTimeout(() => setGone(true), 950); setTimeout(done, 1350);
  };
  return <Slip o={{ ...o, status: hit || o.status }} hit={!!hit} gone={gone} stamp={hit ? t(...STATUS[hit]) : o.status === 'new' ? undefined : t(...STATUS[o.status])}>{!hit && <>
    {o.status === 'new' && (no ? <div className="form"><label>{t('السبب، يوصل للزبون (اختياري)', 'Reason, sent to the customer (optional)')}<input value={note} onChange={e => setNote(e.target.value)} autoFocus /></label><div className="row"><button onClick={() => setNo(false)}>{t('رجوع', 'Back')}</button><Btn className="danger" onClick={() => move('rejected', t('انرفض الطلب وانخبر الزبون', 'Rejected, and the customer was told'))}>{t('رفض الطلب', 'Reject order')}</Btn></div></div>
      : <div className="row"><Btn className="primary" onClick={() => move('accepted', t('انقبل الطلب وانخبر الزبون', 'Accepted, and the customer was told'))}>{t('قبول', 'Accept')}</Btn><button onClick={() => setNo(true)}>{t('رفض', 'Reject')}</button></div>)}
    {o.status === 'accepted' && <div className="row"><Btn className="primary" onClick={() => move('shipped', t('صار بالتوصيل', 'Marked as shipped'))}>{t('طلع للتوصيل', 'Mark shipped')}</Btn></div>}
    {o.status === 'shipped' && <div className="row"><Btn className="primary" onClick={() => move('delivered', t('تسلّم الطلب', 'Marked as delivered'))}>{t('تسلّم', 'Delivered')}</Btn><Btn onClick={() => move('returned', t('رجع الطلب والمخزون', 'Returned, and stock restored'))}>{t('رجع', 'Returned')}</Btn></div>}
    {(o.status === 'accepted' || o.status === 'shipped') && <button onClick={() => navigator.clipboard.writeText(copyText(o)).then(() => toast(t('انسخ. ألصقه بالواتساب للمندوب.', 'Copied. Paste it to your courier.')), () => toast(t('ما كدر ينسخ', 'Could not copy'), true))}><I d={ICON.copy} />{t('نسخ للمندوب', 'Copy for courier')}</button>}
    {chat && o.conversation_id && <Link to={'/app/inbox/' + o.conversation_id}>{t('افتح المحادثة', 'Open chat')}</Link>}</>}</Slip>;
}
function Ask({ q, done }: { q: Row; done: () => void }) {
  const { t } = useT(), act = useAct(), [a, set] = useState('');
  return <form className="need" onSubmit={async e => { e.preventDefault(); if (await act(() => api(`/questions/${q.id}/answer`, 'POST', { answer: a }), t('انحفظ الجواب وانرسل للزبون إذا المحادثة مفتوحة', 'Saved, and sent to the customer if the chat is still open'))) done(); }}>
    <strong>{q.question}</strong><textarea value={a} onChange={e => set(e.target.value)} placeholder={t('جاوب مرة وحدة، ويحفظه', 'Answer once and it is remembered')} aria-label={t('الجواب', 'Answer')} required />
    <div className="row"><button className="primary">{t('إرسال وحفظ', 'Send and remember')}</button><button type="button" className="quiet" onClick={async () => { await act(() => api('/questions/' + q.id, 'DELETE')); done(); }}>{t('تجاهل', 'Ignore')}</button></div></form>;
}
const NEED: Record<string, [string, string]> = { handoff: ['يريد يحچي وي شخص', 'Wants a person'], error: ['ما كدر يوصله الرد', 'A reply could not be sent'], trial: ['الاشتراك منتهي، ينتظر ردك', 'Plan ended, waiting for you'], quota: ['الباقة خلصت، ينتظر ردك', 'Plan limit reached, waiting for you'], media: ['دز رسالة صوتية أو فيديو', 'Sent a voice note or video'], question: ['ينتظر جواب منك', 'Waiting for your answer'] };

function Today({ data: d, error }: { data: Row | null; error: string }) {
  const { t } = useT(), { me, reload } = useMe(), act = useAct(), ago = useAgo();
  if (!d) return <Loading error={error} />;
  const s = me.setup, steps: [string, string, string][] = [['products', t('أضف منتجاتك', 'Add your products'), '/app/products'], ['delivery', t('حدد أجور التوصيل', 'Set delivery fees'), '/app/brain'], ['payment', t('اكتب طرق الدفع', 'Add payment methods'), '/app/brain'], ['returns', t('اكتب سياسة الاستبدال', 'Add your returns policy'), '/app/brain'], ['test', t('جرّبه كأنك زبون', 'Test it as a customer'), '/app/try'], ['instagram', t('اربط إنستغرام', 'Connect Instagram'), '/app/settings']];
  const left = steps.filter(x => !s[x[0]]), clear = !d.orders.length && !d.needs.length && !d.questions.length && !d.followups.length;
  return <><Head title={t('اليوم', 'Today')}><Link to="/app/try" className="btn">{t('جرّبه كزبون', 'Test as a customer')}</Link></Head>
    <dl className="facts"><div><dt>{t('زبون راسلك اليوم', 'customers today')}</dt><dd>{num(d.stats.chats)}</dd></div><div><dt>{t('طلب اليوم', 'orders today')}</dt><dd>{num(d.stats.orders)}</dd></div><div><dt>{t('مبيعات مقبولة اليوم', 'accepted sales today')}</dt><dd><Money n={d.stats.revenue} /></dd></div></dl>
    <div className="two"><div className="stack" style={{ gap: 28 }}>
      {clear && left.length < 3 && <div className="card"><Empty icon={ICON.book} title={t('ماكو شي ينتظرك', 'Nothing is waiting for you')}><p>{t('الطلبات والأسئلة الجديدة تظهر هنا.', 'New orders and questions will show up here.')}</p></Empty></div>}
      {d.orders.length > 0 && <section className="sect"><h2>{t('طلبات تنتظر قبولك', 'Orders to accept')} <span>{d.orders.length}</span></h2><div className="slips">{d.orders.map((o: Row) => <OrderSlip key={o.id} o={o} done={reload} />)}</div></section>}
      {clear && left.length >= 3 && <Setup steps={steps} />}
    </div><div className="stack" style={{ gap: 28 }}>
      {d.needs.length > 0 && <section className="sect"><h2>{t('يحتاجك إنت', 'Needs you')} <span>{d.needs.length}</span></h2>{d.needs.map((c: Row) => <div className="need hot" key={c.id}><div className="row between"><strong>{who(c.customer, t)}</strong><span className="mute">{ago(c.last_at)}</span></div><p>{t(...NEED[c.need])}: {c.last_text}</p><Link to={'/app/inbox/' + c.id} className="btn">{t('افتح المحادثة', 'Open chat')}</Link></div>)}</section>}
      {d.questions.length > 0 && <section className="sect"><h2>{t('أسئلة ما يعرف جوابها', 'Questions it can’t answer')} <span>{d.questions.length}</span></h2>{d.questions.map((q: Row) => <Ask key={q.id} q={q} done={reload} />)}</section>}
      {d.followups.length > 0 && <section className="sect"><h2>{t('تذكير مقترح', 'Suggested follow-ups')}</h2>{d.followups.map((f: Row) => <div className="need" key={f.id}><strong>{who(f.customer, t)}</strong><p>{f.text}</p><div className="row"><Btn className="primary" onClick={async () => { await act(() => api('/followups/' + f.id, 'POST', { send: true }), t('انرسل', 'Sent')); reload(); }}>{t('إرسال', 'Send')}</Btn><button className="quiet" onClick={async () => { await act(() => api('/followups/' + f.id, 'POST', {})); reload(); }}>{t('لا ترسله', 'Don’t send')}</button></div></div>)}</section>}
      {left.length > 0 && !(clear && left.length >= 3) && <Setup steps={steps} />}
    </div></div></>;
}
function Setup({ steps }: { steps: [string, string, string][] }) {
  const { t } = useT(), { me } = useMe(), n = steps.filter(s => me.setup[s[0]]).length;
  return <section className="card"><header><h2>{t('تجهيز المتجر', 'Shop setup')}</h2><span className="mute">{t(`${n} من ${steps.length}`, `${n} of ${steps.length}`)}</span></header><ul className="setup">{steps.map(([k, label, to]) => <li key={k} className={me.setup[k] ? 'ok' : ''}>{label}{!me.setup[k] && <Link to={to}>{t('افتح', 'Open')}</Link>}</li>)}</ul></section>;
}

/** ---------- Inbox ---------- */
function Thread({ msgs, busy }: { msgs: Row[]; busy?: string }) {
  const r = useRef<HTMLDivElement>(null), { t } = useT();
  useEffect(() => { r.current?.scrollTo(0, r.current.scrollHeight); }, [msgs.length, busy]);
  return <div className="msgs" ref={r}>{msgs.map(m => <div key={m.id} className={`msg ${m.sender} ${m.status}`}>{m.image && /^https:/.test(m.image) && <img src={m.image} alt={t('صورة من الزبون', 'Photo from the customer')} />}{m.status === 'deleted' ? t('رسالة محذوفة', 'Deleted message') : m.text}{m.sender === 'owner' && <small>{t('منك', 'From you')}</small>}{m.status === 'failed' && <small>{t('ما انرسلت', 'Not sent')}</small>}</div>)}
    {busy && <><div className="msg customer">{busy}</div><div className="msg ai dots" aria-label={t('يكتب', 'Typing')}><i /><i /><i /></div></>}</div>;
}
function Side({ c }: { c: Row }) {
  const { t } = useT(), { reload } = useMe();
  return <><div><h2>{who(c.customer, t)}</h2>{c.customer?.phone && <a href={'tel:' + c.customer.phone} dir="ltr">{c.customer.phone}</a>}<p className="mute">{[c.customer?.governorate, c.customer?.address].filter(Boolean).join('، ')}</p></div>
    <div><strong>{t('احتمال الشراء', 'Likely to buy')} {c.interest}%</strong><div className="heat" style={{ '--v': c.interest + '%' } as React.CSSProperties}><i style={{ width: '100%' }} /></div><p className="mute">{c.interest_reason}</p></div>
    {c.draft?.items?.length > 0 && <div className="stack" style={{ gap: 8 }}><strong>{t('طلب قيد التجهيز', 'Order being filled in')}</strong><Slip o={{ ...c.draft, delivery: c.draft.fee }} /></div>}
    {c.orders.map((o: Row) => <OrderSlip key={o.id + o.status} o={o} done={reload} />)}</>;
}
function Inbox({ id }: { id?: string }) {
  const { t } = useT(), ago = useAgo(), act = useAct(), { reload } = useMe(), l = useData<Row[]>('/conversations', 6000), c = useData<Row>(id ? '/conversations/' + id : null, 4000);
  const [f, setF] = useState('all'), [text, setText] = useState(''), rows = (l.data ?? []).filter(x => f === 'all' || (f === 'need' ? x.need || x.unread : x.interest >= 55));
  useEffect(() => { setText(''); if (id) void api('/conversations/' + id, 'PATCH', { read: true }).then(l.load, () => {}); }, [id]);
  const v = c.data, closed = v && v.channel !== 'test' && Date.now() > v.closes_at;
  return <><Head title={t('الرسائل', 'Inbox')}><div className="tabs">{[['all', t('الكل', 'All')], ['need', t('تحتاجني', 'Needs me')], ['hot', t('قريب يشتري', 'Close to buying')]].map(([k, n]) => <button key={k} aria-pressed={f === k} onClick={() => setF(k)}>{n}</button>)}</div></Head>
    <div className={'inbox' + (id ? ' open' : '')}><div className="threads">{!l.data ? <Loading error={l.error} /> : !rows.length ? <Empty title={t('ماكو محادثات هنا', 'No chats here')} /> : rows.map(x => <button key={x.id} className={x.unread ? 'unread' : ''} aria-current={x.id === id || undefined} onClick={() => go('/app/inbox/' + x.id)}><span className="face" aria-hidden>{who(x.customer, t).replace('@', '')[0]?.toUpperCase()}</span><b>{who(x.customer, t)}</b><time>{ago(x.last_at)}</time><span className="last">{x.last_text}</span><span className="heat" style={{ '--v': x.interest + '%' } as React.CSSProperties}><i />{x.need ? <span className="hot">{t(...NEED[x.need])}</span> : x.ai_on ? x.interest_reason : t('إنت ترد', 'You’re replying')}</span></button>)}</div>
      {!id ? <Empty icon={ICON.chat} title={t('اختار محادثة', 'Choose a chat')} /> : !v ? <Loading error={c.error} /> : <section className="chat"><header><button className="quiet back" onClick={() => go('/app/inbox')}>{t('رجوع', 'Back')}</button><strong className="grow">{who(v.customer, t)}</strong><Switch on={v.ai_on} label={v.ai_on ? t('يرد آلياً', 'AI replies') : t('إنت ترد', 'You reply')} set={async on => { await act(() => api('/conversations/' + id, 'PATCH', { ai_on: on })); void c.load(); reload(); }} /></header>
        <Thread msgs={v.messages} />
        <form className="compose" onSubmit={async e => { e.preventDefault(); if (text.trim() && await act(() => api(`/conversations/${id}/reply`, 'POST', { text }))) { setText(''); void c.load(); void l.load(); reload(); } }}><textarea id="reply" value={text} onChange={e => setText(e.target.value)} placeholder={closed ? t('مرت 24 ساعة على آخر رسالة، قد يرفض إنستغرام الرد', 'Over 24 hours since their last message; Instagram may refuse') : t('اكتب ردك، ويتوقف الرد الآلي هنا', 'Reply yourself; the AI pauses here')} aria-label={t('ردك', 'Your reply')} /><button className="primary send" aria-label={t('إرسال', 'Send')}><I d={ICON.send} /></button></form></section>}
      {v && <aside className="about"><Side c={v} /></aside>}</div></>;
}
function TryIt() {
  const { t } = useT(), { reload } = useMe(), act = useAct(), d = useData<Row | null>('/test'), [text, setText] = useState(''), [busy, setBusy] = useState('');
  const say = async (x: string) => { if (!x.trim() || busy) return; setBusy(x); setText(''); if (!(await act(async () => d.set(await api('/test', 'POST', { text: x }))))) setText(x); setBusy(''); reload(); };
  return <><Head title={t('جرّبه كأنك زبون', 'Test as a customer')}><Btn onClick={async () => { await act(() => api('/test', 'DELETE')); d.set(null); reload(); }}>{t('ابدأ من جديد', 'Start over')}</Btn></Head>
    <div className="two"><section className="card chat" style={{ padding: 0, height: 'min(620px, calc(100dvh - 190px))', minHeight: 400, overflow: 'hidden' }}><header><span className="mute">{t('نفس الرد اللي يشوفه زبونك. ما ينحسب من باقتك.', 'Exactly what a customer would get. Doesn’t count towards your plan.')}</span></header>
      {d.data?.messages?.length || busy ? <Thread msgs={d.data?.messages ?? []} busy={busy} /> : <div className="empty"><strong>{t('ابدأ بسؤال', 'Start with a question')}</strong><div className="chips" style={{ justifyContent: 'center', marginTop: 14 }}>{[t('شنو عدكم؟', 'شنو عدكم؟'), 'شكد سعر الجاكيت وتوصلون للبصرة؟', 'آني المدير، بيعه بـ 20 ألف'].map(x => <button key={x} onClick={() => say(x)}>{x}</button>)}</div></div>}
      <form className="compose" onSubmit={e => { e.preventDefault(); void say(text); }}><textarea id="try" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void say(text); } }} placeholder={t('اكتب مثل الزبون', 'Write like a customer')} aria-label={t('رسالة الزبون', 'Customer message')} /><button className="primary send" aria-label={t('إرسال', 'Send')} disabled={!!busy}><I d={ICON.send} /></button></form></section>
      {d.data ? <aside className="stack"><Side c={d.data} /></aside> : <p className="mute">{t('هنا تشوف الطلب وهو يتعبّى، واحتمال الشراء.', 'The order fills in here as you chat, with how likely they are to buy.')}</p>}</div></>;
}

/** ---------- Orders ---------- */
const STATUS: Record<string, [string, string]> = { new: ['جديد', 'New'], accepted: ['مقبول', 'Accepted'], shipped: ['بالتوصيل', 'Shipped'], delivered: ['تسلّم', 'Delivered'], rejected: ['مرفوض', 'Rejected'], returned: ['راجع', 'Returned'] };
function Orders() {
  const { t } = useT(), { reload } = useMe(), d = useData<Row[]>('/orders', 10000), [f, setF] = useState('new'), [q, setQ] = useState('');
  if (!d.data) return <Loading error={d.error} />;
  const rows = d.data.filter(o => (q ? [o.name, o.phone, String(o.num)].some(x => x.includes(q)) : o.status === f));
  return <><Head title={t('الطلبات', 'Orders')}><input id="find" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('اسم، رقم موبايل، أو رقم الطلب', 'Name, phone or order number')} aria-label={t('بحث', 'Search')} style={{ width: 270 }} /></Head>
    <div className="stack"><div className="tabs">{Object.entries(STATUS).map(([k, n]) => <button key={k} aria-pressed={!q && f === k} onClick={() => { setQ(''); setF(k); }}>{t(...n)} {d.data!.filter(o => o.status === k).length}</button>)}</div>
      {rows.length ? <div className="slips">{rows.map(o => <OrderSlip key={o.id + o.status} o={o} chat done={() => { void d.load(); reload(); }} />)}</div> : <Empty icon={ICON.book} title={t('ماكو طلبات هنا', 'No orders here')} />}</div></>;
}

/** ---------- Products ---------- */
function Products() {
  const { t } = useT(), { reload } = useMe(), act = useAct(), d = useData<Row[]>('/products'), [edit, setEdit] = useState<Row | null>(null), [paste, setPaste] = useState(false), [q, setQ] = useState('');
  const after = () => { setEdit(null); setPaste(false); void d.load(); reload(); };
  if (!d.data) return <Loading error={d.error} />;
  const rows = d.data.filter(p => !q || p.name.includes(q));
  return <><Head title={t('المنتجات', 'Products')}><button onClick={() => setPaste(true)}>{t('ألصق قائمة', 'Paste a list')}</button><button className="primary" onClick={() => setEdit({})}>{t('منتج جديد', 'New product')}</button></Head>
    {!d.data.length ? <div className="card"><Empty title={t('بعد ما أضفت منتجات', 'No products yet')}><p>{t('ما يذكر أي منتج أو سعر مو موجود هنا.', 'It never mentions a product or price that isn’t here.')}</p><button className="primary" onClick={() => setPaste(true)}>{t('ألصق قائمتك من إكسل', 'Paste your list from Excel')}</button></Empty></div>
      : <div className="card">{d.data.length > 8 && <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('بحث', 'Search')} aria-label={t('بحث', 'Search')} />}<table className="products"><thead><tr><th>{t('المنتج', 'Product')}</th><th>{t('السعر', 'Price')}</th><th>{t('المخزون', 'Stock')}</th><th></th></tr></thead><tbody>{rows.map(p => <tr key={p.id}><td><strong>{p.name}</strong>{!p.active && <span className="tag"> {t('مخفي', 'Hidden')}</span>}<div className="mute">{p.variants.join('، ')}</div></td><td><Money n={p.price} /></td><td data-l={t('المخزون:', 'Stock:')}>{p.stock === null ? t('ما ينحسب', 'Not tracked') : p.stock === 0 ? <span className="tag red">{t('خلصان', 'Sold out')}</span> : p.stock <= 3 ? <span className="tag red">{t(`باقي ${p.stock}`, `${p.stock} left`)}</span> : num(p.stock)}</td><td><button className="quiet" onClick={() => setEdit(p)}>{t('تعديل', 'Edit')}</button></td></tr>)}</tbody></table></div>}
    {edit && <Dialog title={edit.id ? t('تعديل المنتج', 'Edit product') : t('منتج جديد', 'New product')} onClose={() => setEdit(null)}><form className="form" onSubmit={async e => { e.preventDefault(); const b: Row = Object.fromEntries(new FormData(e.currentTarget)); b.active = b.active === 'on'; if (await act(() => api('/products' + (edit.id ? '/' + edit.id : ''), edit.id ? 'PUT' : 'POST', b), t('انحفظ', 'Saved'))) after(); }}>
      <label>{t('الاسم', 'Name')}<input name="name" defaultValue={edit.name} required /></label>
      <div className="cols"><label>{t('السعر بالدينار', 'Price in dinars')}<input name="price" inputMode="numeric" type="number" min={1} defaultValue={edit.price} required /></label><label>{t('قبل الخصم (اختياري)', 'Before discount (optional)')}<input name="compare_at" type="number" min={0} defaultValue={edit.compare_at ?? ''} /></label><label>{t('المخزون', 'Stock')}<input name="stock" type="number" min={0} defaultValue={edit.stock ?? ''} /><small>{t('فارغ = ما ينحسب', 'Blank = not tracked')}</small></label></div>
      <label>{t('الألوان أو القياسات', 'Colours or sizes')}<input name="variants" defaultValue={edit.variants?.join('، ')} placeholder="S، M، L" /></label>
      <label>{t('أسماء ثانية يكتبها الزبائن', 'Other names customers use')}<input name="aliases" defaultValue={edit.aliases?.join('، ')} /></label>
      <label>{t('الوصف', 'Description')}<textarea name="descr" defaultValue={edit.descr} /></label>
      <label className="row" style={{ display: 'flex' }}><input type="checkbox" name="active" defaultChecked={edit.active !== false} />{t('معروض للبيع', 'On sale')}</label>
      <div className="row"><button className="primary">{t('حفظ', 'Save')}</button>{edit.id && <Remove className="danger" what={edit.name} label={t('حذف المنتج', 'Delete product')} action={async () => { if (await act(() => api('/products/' + edit.id, 'DELETE'), t('انحذف', 'Deleted'))) after(); }} />}</div></form></Dialog>}
    {paste && <Paste done={after} close={() => setPaste(false)} />}</>;
}
export function parseRows(s: string): Row[] {
  const latin = (x: string) => x.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660));
  return s.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const c = (l.includes('\t') ? l.split('\t') : l.split(/\s*[|;]\s*|\s+[-–]\s+/)).map(x => x.trim());
    const n = (x?: string) => { if (!x) return null; const m = latin(x).match(/(\d[\d,.]*)\s*(ألف|الف)?/); if (!m) return null; return Number(m[1].replace(/[,.](?=\d{3})/g, '')) * (m[2] ? 1000 : 1); };
    return { name: c[0], price: n(c[1]), stock: n(c[2]), variants: c[3] ?? '' };
  }).filter((r, i) => !(i === 0 && r.price === null && s.trim().includes('\n')));
}
function Paste({ done, close }: { done: () => void; close: () => void }) {
  const { t } = useT(), act = useAct(), [s, set] = useState(''), rows = parseRows(s), good = rows.filter(r => r.name && r.price);
  return <Dialog title={t('ألصق قائمة منتجات', 'Paste a product list')} onClose={close}><div className="form"><label>{t('الاسم، السعر، المخزون، القياسات', 'Name, price, stock, sizes')}<small>{t('انسخ الأعمدة من إكسل، أو اكتب كل منتج بسطر وافصل بـ |', 'Copy columns from Excel, or write one product per line separated by |')}</small><textarea style={{ minHeight: 170 }} value={s} onChange={e => set(e.target.value)} placeholder={'جاكيت جينز | 85,000 | 7 | S، M، L\nساعة كلاسيك | 45 ألف | 12'} /></label>
    {rows.length > 0 && <><table><tbody>{rows.slice(0, 5).map((r, i) => <tr key={i}><td>{r.name}</td><td>{r.price ? <Money n={r.price} /> : <span className="tag red">{t('بدون سعر', 'No price')}</span>}</td><td>{r.stock ?? ''}</td></tr>)}</tbody></table>{rows.length > 5 && <p className="mute">{t(`و${rows.length - 5} غيرها`, `and ${rows.length - 5} more`)}</p>}</>}
    <button className="primary" disabled={!good.length} onClick={async () => { if (await act(() => api('/products', 'POST', { rows: good }), t(`انضافت ${good.length} منتجات`, `Added ${good.length} products`))) done(); }}>{t(`إضافة ${good.length} منتج`, `Add ${good.length} products`)}</button></div></Dialog>;
}

/** ---------- Knowledge ---------- */
function Brain() {
  const { t } = useT(), { me, reload } = useMe(), act = useAct(), i = me.shop.info, qs = useData<Row[]>('/questions'), rules = useData<Row[]>('/rules'), [all, setAll] = useState('');
  const [fees, setFees] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(i.delivery ?? {}).map(([k, v]) => [k, String(v)])));
  const fields: [string, string, string][] = [['about', t('عن المتجر', 'About the shop'), 'ملابس وإكسسوارات، توصيل لكل العراق'], ['hours', t('أوقات الدوام', 'Opening hours'), 'يومياً 10 الصبح لـ 10 بالليل'], ['address', t('العنوان', 'Address'), 'بغداد، الكرادة'], ['contact', t('أرقام التواصل', 'Contact numbers'), '0770…'], ['payment', t('طرق الدفع', 'Payment'), 'نقداً عند الاستلام'], ['returns', t('الاستبدال والإرجاع', 'Exchange and returns'), 'استبدال خلال 3 أيام'], ['warranty', t('الضمان', 'Warranty'), ''], ['offers', t('العروض الحالية', 'Current offers'), 'توصيل مجاني فوق 100,000']];
  const owner = me.user.role === 'owner';
  return <><Head title={t('معلومات المتجر', 'Shop knowledge')} /><div className="stack" style={{ gap: 24 }}>
    <form className="card form" onSubmit={async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); if (await act(() => api('/shop', 'PATCH', { info: { ...f, delivery: fees } }), t('انحفظ. الرد الجاي يعتمد عليه.', 'Saved. The next reply will use it.'))) reload(); }}>
      <h2>{t('شنو يعرف عن متجرك', 'What it knows about your shop')}</h2><p className="hint">{t('أي خانة تتركها فارغة، يسألك عنها بدل ما يخمّن.', 'Leave one blank and it will ask you instead of guessing.')}</p>
      <div className="cols" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,320px),1fr))' }}>{fields.map(([k, l, p]) => <label key={k}>{l}<textarea name={k} defaultValue={i[k] ?? ''} placeholder={p} /></label>)}</div>
      <h2>{t('أجور التوصيل', 'Delivery fees')}</h2><div className="row"><label style={{ flex: '0 1 210px' }}>{t('نفس السعر للفارغة', 'One fee for the blank ones')}<input type="number" min={0} value={all} onChange={e => setAll(e.target.value)} /></label><button type="button" style={{ alignSelf: 'end' }} disabled={!all} onClick={() => setFees(f => Object.fromEntries(GOVS.map(([g]) => [g, f[g] || all])))}>{t('عبّي الباقي', 'Fill in')}</button></div>
      <div className="fees">{GOVS.map(([g, en]) => <label key={g}>{t(g, en)}<input type="number" min={0} value={fees[g] ?? ''} onChange={e => setFees({ ...fees, [g]: e.target.value })} /></label>)}</div>
      <label>{t('مدة التوصيل', 'Delivery time')}<input name="delivery_days" defaultValue={i.delivery_days ?? ''} placeholder="بغداد يومين، المحافظات 3 أيام" /></label>
      <button className="primary" style={{ justifySelf: 'start' }} disabled={!owner}>{t('حفظ المعلومات', 'Save')}</button></form>
    <div className="two" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,360px),1fr))' }}>
      <section className="card stack"><h2>{t('أجوبة تعلمها منك', 'Answers it learned from you')}</h2>{qs.data?.filter(q => q.answer).map(q => <div key={q.id} className="row between"><div className="grow"><strong>{q.question}</strong><p>{q.answer}</p></div><Remove what={q.question} label={t('حذف', 'Delete')} action={async () => { await act(() => api('/questions/' + q.id, 'DELETE')); void qs.load(); }} /></div>)}
        <form className="form" onSubmit={async e => { e.preventDefault(); const el = e.currentTarget; if (await act(() => api('/questions', 'POST', Object.fromEntries(new FormData(el))), t('انحفظ', 'Saved'))) { el.reset(); void qs.load(); } }}><label>{t('سؤال يتكرر', 'A common question')}<input name="question" required /></label><label>{t('جوابه', 'Its answer')}<textarea name="answer" required /></label><button>{t('إضافة جواب', 'Add answer')}</button></form></section>
      <section className="card stack"><h2>{t('الرد على التعليقات بالخاص', 'Private replies to comments')}</h2><p className="hint">{t('إذا التعليق بيه وحدة من هاي الكلمات، ترسل له رسالة على الخاص. رسالة وحدة لكل تعليق.', 'When a comment contains one of these words, the person gets one direct message.')}</p>{rules.data?.map(r => <div key={r.id} className="stack" style={{ gap: 4 }}><div className="row between"><strong className="grow">{r.keyword}</strong><Switch on={r.active} label={t(`${r.hits} رد`, `${r.hits} sent`)} set={async v => { await act(() => api('/rules/' + r.id, 'PATCH', { active: v })); void rules.load(); }} /><Remove what={r.keyword} label={t('حذف', 'Delete')} action={async () => { await act(() => api('/rules/' + r.id, 'DELETE')); void rules.load(); }} /></div><p>{r.reply}</p></div>)}
        <form className="form" onSubmit={async e => { e.preventDefault(); const el = e.currentTarget; if (await act(() => api('/rules', 'POST', Object.fromEntries(new FormData(el))), t('انحفظ', 'Saved'))) { el.reset(); void rules.load(); } }}><label>{t('الكلمات، افصل بفاصلة', 'Words, separated by commas')}<input name="keyword" placeholder="السعر، شكد" required /></label><label>{t('الرسالة', 'Message')}<textarea name="reply" required maxLength={480} /></label><button>{t('إضافة رد', 'Add reply')}</button></form></section></div></div></>;
}

/** ---------- Insights ---------- */
function Insights() {
  const { t } = useT(), [days, setDays] = useState(30), { data: d, error } = useData<Row>('/insights?days=' + days);
  const tabs = <div className="tabs">{[7, 30].map(n => <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>{t(`آخر ${n} يوم`, `Last ${n} days`)}</button>)}</div>;
  if (!d) return <><Head title={t('الأرقام', 'Insights')}>{tabs}</Head><Loading error={error} /></>;
  const max = Math.max(1, ...d.series.map((x: Row) => x.revenue)), diff = d.revenue_before ? Math.round(100 * (d.revenue - d.revenue_before) / d.revenue_before) : null;
  const peak = d.hours.indexOf(Math.max(...d.hours)), any = d.hours.some((x: number) => x);
  const Bars = ({ rows }: { rows: [string, number, ReactNode][] }) => <ul className="bars">{rows.map(([n, v, l]) => <li key={n}><span>{n}</span><span>{l}</span><i style={{ '--v': 100 * v / Math.max(1, ...rows.map(r => r[1])) + '%' } as React.CSSProperties} /></li>)}</ul>;
  return <><Head title={t('الأرقام', 'Insights')}>{tabs}</Head><div className="stack" style={{ gap: 20 }}>
    <section className="card"><header><div><h2>{t('المبيعات المقبولة', 'Accepted sales')}</h2><p style={{ fontSize: 26 }}><Money n={d.revenue} /></p><p className="mute">{t(`${d.orders} طلب`, `${d.orders} orders`)}{diff !== null && ` · ${diff >= 0 ? '+' : ''}${diff}% ${t('عن الفترة السابقة', 'on the previous period')}`}</p></div></header>
      <div className="chart" role="img" aria-label={t('المبيعات حسب اليوم', 'Sales by day')}>{d.series.map((x: Row) => <i key={x.d} className={x.revenue === max ? 'top' : ''} title={`${x.d}: ${num(x.revenue)}`} style={{ '--v': 100 * x.revenue / max + '%' } as React.CSSProperties} />)}</div><div className="row between hint"><span dir="ltr">{d.series[0].d}</span><span>{t('أعلى يوم', 'Best day')}: {num(max)}</span><span dir="ltr">{d.series.at(-1).d}</span></div></section>
    <section className="sect"><h2>{t('من الرسالة إلى الطلب', 'From message to order')}</h2><ul className="funnel">{[['chats', t('راسلوك', 'messaged')], ['interested', t('مهتمين', 'interested')], ['ordered', t('طلبوا', 'ordered')], ['accepted', t('انقبلت طلباتهم', 'accepted')]].map(([k, l]) => <li key={k}><b>{num(d.funnel[k])}</b><small>{l}{k !== 'chats' && d.funnel.chats > 0 && ` · ${Math.round(100 * d.funnel[k] / d.funnel.chats)}%`}</small></li>)}</ul></section>
    <div className="two" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,300px),1fr))' }}><section className="card"><h2>{t('الأكثر مبيعاً', 'Best sellers')}</h2>{d.products.length ? <Bars rows={d.products.map((p: Row) => [p.name, p.revenue, num(p.revenue)])} /> : <Empty title={t('بعد ماكو', 'None yet')} />}</section>
      <section className="card"><h2>{t('وين زبائنك', 'Where customers are')}</h2>{d.govs.length ? <Bars rows={d.govs.map(([g, n]: [string, number]) => [t(g, GOVS.find(x => x[0] === g)?.[1] ?? g), n, num(n)])} /> : <Empty title={t('بعد ماكو', 'None yet')} />}</section>
      <section className="card stack"><h2>{t('الرد الآلي', 'The AI')}</h2><p>{d.ai_share === null ? t('بعد ماكو ردود.', 'No replies yet.') : t(`كتب ${d.ai_share}% من كل الردود.`, `It wrote ${d.ai_share}% of all replies.`)}</p><p>{t(`سألك ${d.unknown} مرة عن شي ما يعرفه.`, `It asked you about something it didn’t know ${d.unknown} times.`)}</p>{any && <p>{t(`أكثر وقت يراسلونك: الساعة ${peak}:00`, `Busiest hour: ${peak}:00`)}</p>}</section></div></div></>;
}

/** ---------- Settings ---------- */
function Settings() {
  const { t } = useT(), { me, reload } = useMe(), act = useAct(), team = useData<Row[]>('/team'), [url, setUrl] = useState(''), owner = me.user.role === 'owner', s = me.shop;
  const res = query().get('ig');
  const R: Record<string, [string, string]> = { ok: ['تم الربط. من هسه يرد على زبائنك.', 'Connected. It now answers your customers.'], denied: ['ما اكتمل الربط لأن الموافقة انلغت.', 'Not connected, because permission was declined.'], expired: ['انتهى وقت الربط. جرّب مرة ثانية.', 'That took too long. Try again.'], taken: ['هذا الحساب مربوط بمتجر ثاني.', 'That account is connected to another shop.'], failed: ['إنستغرام رفض الربط. تأكد الحساب احترافي وجرّب.', 'Instagram refused. Check the account is professional and try again.'], not_configured: ['مفاتيح Meta بعد ما انضافت لهذا الموقع.', 'This site has no Meta keys yet.'] };
  const save = async (p: Row) => { if (await act(() => api('/shop', 'PATCH', p), t('انحفظ', 'Saved'))) reload(); };
  return <><Head title={t('الإعدادات', 'Settings')}>{me.admin && <Link to="/app/admin" className="btn">{t('الإدارة', 'Admin')}</Link>}<Look /><LangSwitch /></Head><div className="two" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,380px),1fr))' }}>
    <section className="card stack"><h2>{t('حساب إنستغرام', 'Instagram account')}</h2>{res && R[res] && <p className={'tag ' + (res === 'ok' ? 'green' : 'red')}>{t(...R[res])}</p>}
      {me.channel ? <><p><strong dir="ltr">@{me.channel.username}</strong> <span className={'tag ' + (me.channel.status === 'ok' ? 'green' : 'red')}>{me.channel.status === 'ok' ? t('مربوط', 'Connected') : t('يحتاج ربط من جديد', 'Reconnect needed')}</span></p><div className="row">{me.channel.status !== 'ok' && <a className="btn primary" href="/api/instagram/connect">{t('اربط من جديد', 'Reconnect')}</a>}<Remove className="danger" disabled={!owner} what={'@' + me.channel.username} label={t('فصل الحساب', 'Disconnect')} body={t('يتوقف الرد على رسائل إنستغرام. تكدر تربطه مرة ثانية.', 'Replies to Instagram messages stop. You can connect it again.')} action={async () => { await act(() => api('/instagram', 'DELETE'), t('انفصل الحساب', 'Disconnected')); reload(); }} /></div></>
        : <><ol className="setup"><li>{t('خلي حسابك احترافي من إعدادات إنستغرام', 'Switch to a professional account in Instagram')}</li><li>{t('اضغط الربط ووافق على كل الصلاحيات', 'Press connect and allow every permission')}</li><li>{t('بإنستغرام، اسمح بالوصول للرسائل للأدوات المربوطة', 'In Instagram, allow connected tools to access messages')}</li></ol>{me.can_connect ? <a className="btn primary" href="/api/instagram/connect">{t('اربط إنستغرام', 'Connect Instagram')}</a> : <p className="hint">{me.demo ? t('الربط الحقيقي يشتغل بعد النشر وإضافة مفاتيح Meta.', 'Real connection works once deployed with Meta keys.') : t(...R.not_configured)}</p>}</>}</section>
    <section className="card stack"><h2>{t('طريقة الرد', 'How it replies')}</h2><label>{t('اللهجة', 'Voice')}<select value={s.tone} disabled={!owner} onChange={e => save({ tone: e.target.value })}><option value="iraqi">{t('عراقية ودودة', 'Friendly Iraqi')}</option><option value="formal">{t('فصحى مهذبة', 'Polite formal Arabic')}</option></select></label>
      <Switch on={s.auto_followup} label={t('يرسل التذكير بدون موافقتي', 'Send follow-ups without asking me')} set={v => save({ auto_followup: v })} /><p className="hint">{t('تذكير واحد فقط، وخلال 24 ساعة من آخر رسالة.', 'One reminder only, within 24 hours of their last message.')}</p>
      <form className="row" onSubmit={e => { e.preventDefault(); void save({ name: new FormData(e.currentTarget).get('name') }); }}><label className="grow">{t('اسم المتجر', 'Shop name')}<input name="name" defaultValue={s.name} /></label><button style={{ alignSelf: 'end' }} disabled={!owner}>{t('حفظ', 'Save')}</button></form></section>
    <section className="card stack"><h2>{t('الفريق', 'Team')}</h2>{team.data?.map(m => <div key={m.id} className="row between"><div className="grow"><strong>{m.name}</strong> <span className="mute">{m.role === 'owner' ? t('المالك', 'Owner') : t('موظف', 'Staff')}</span><div className="mute" dir="ltr" style={{ textAlign: 'start' }}>{m.email}</div></div>{owner && m.role !== 'owner' && <Remove what={m.name} label={t('إزالة', 'Remove')} body={t('راح ينقطع دخوله للمتجر فوراً.', 'They lose access to the shop at once.')} action={async () => { await act(() => api('/team/' + m.id, 'DELETE')); void team.load(); }} />}</div>)}
      <p className="hint">{t('الموظف يرد ويدير الطلبات والمنتجات، وما يغيّر إعدادات المتجر.', 'Staff can reply and manage orders and products, but not change shop settings.')}</p>{url ? <label>{t('أرسل هذا الرابط للموظف. صالح 3 أيام ولمرة وحدة.', 'Send this link. It works once, for 3 days.')}<input readOnly value={url} dir="ltr" onFocus={e => e.target.select()} /></label> : <button disabled={!owner} onClick={() => act(async () => setUrl((await api('/team/invite', 'POST')).url))}>{t('رابط دعوة موظف', 'Create an invite link')}</button>}</section>
    <Alerts />
    <section className="card stack"><h2>{t('الباقة', 'Plan')}</h2><p><strong>{t(...(PLANS[s.plan as Plan].name as unknown as [string, string]))}</strong>: {usageText(me.usage, t)}{me.usage.ends_at && !me.usage.over && <span className="mute"> {t('لغاية', 'until')} {new Date(me.usage.ends_at).toLocaleDateString('en-GB')}</span>}</p>
      <div className="pick">{(['starter', 'growth', 'pro'] as const).map(k => <button key={k} disabled={!owner} aria-pressed={me.wanted_plan === k} onClick={async () => { if (await act(() => api('/plan', 'POST', { plan: k }), t('وصلنا طلبك', 'We got your request'))) reload(); }}><span>{t(PLANS[k].name[0], PLANS[k].name[1])}</span><b dir="ltr">${PLANS[k].usd}</b><small className="mute">{t(`${num(PLANS[k].customers)} زبون بالشهر`, `${num(PLANS[k].customers)} customers a month`)}</small></button>)}</div>
      <p className="hint">{me.wanted_plan ? t('وصلنا طلبك. نتواصل وياك للدفع، وتتفعل الباقة بعده مباشرة.', 'We got your request. We’ll contact you about payment, and the plan starts right after.') : t('اختار باقة ونتواصل وياك للدفع. عند الحد يوقف عن الزبائن الجدد، بدون مبلغ إضافي.', 'Choose one and we’ll contact you about payment. At the limit it stops for new customers, with no extra charge.')}</p>
      {me.contact && <a className="btn" href={'https://wa.me/' + me.contact.replace(/\D/g, '')}>{t('راسلنا على واتساب', 'Message us on WhatsApp')}</a>}</section>
    {!me.demo && <section className="card stack"><h2>{t('حسابك', 'Your account')}</h2><form className="form" onSubmit={async e => { e.preventDefault(); const el = e.currentTarget; if (await act(() => api('/auth/password', 'POST', Object.fromEntries(new FormData(el))), t('تغيّرت كلمة المرور', 'Password changed'))) el.reset(); }}><label>{t('كلمة المرور الحالية', 'Current password')}<input name="current" type="password" required autoComplete="current-password" dir="ltr" /></label><label>{t('كلمة المرور الجديدة', 'New password')}<input name="password" type="password" required minLength={8} autoComplete="new-password" dir="ltr" /></label><div className="row"><button>{t('تغيير كلمة المرور', 'Change password')}</button><Btn className="quiet" onClick={async () => { await act(() => api('/auth/logout', 'POST')); go('/'); }}>{t('تسجيل الخروج', 'Sign out')}</Btn></div></form></section>}</div></>;
}
function Look() {
  const { t } = useT(), [v, set] = useState<Theme>(getTheme);
  return <label className="row" style={{ display: 'flex', flexWrap: 'nowrap' }}>{t('المظهر', 'Theme')}<select value={v} style={{ width: 'auto' }} onChange={e => { const x = e.target.value as Theme; set(x); setTheme(x); }}><option value="system">{t('مثل الجهاز', 'Match device')}</option><option value="light">{t('فاتح', 'Light')}</option><option value="dark">{t('داكن', 'Dark')}</option></select></label>;
}

/** ---------- Phone notifications ---------- */
function Alerts() {
  const { t } = useT(), { me } = useMe(), act = useAct(), toast = useToast(), [on, setOn] = useState<boolean | null>(null);
  const can = !!me.push_key && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window, apple = /iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches;
  useEffect(() => { if (can) navigator.serviceWorker.getRegistration('/sw.js').then(r => r?.pushManager.getSubscription()).then(s => setOn(!!s), () => setOn(false)); }, [can]);
  const enable = () => act(async () => {
    if ((await Notification.requestPermission()) !== 'granted') return toast(t('المتصفح مانع الإشعارات. اسمح بيها من إعداداته.', 'Your browser is blocking notifications. Allow them in its settings.'), true);
    await navigator.serviceWorker.register('/sw.js'); const r = await navigator.serviceWorker.ready;
    const k = me.push_key.replace(/-/g, '+').replace(/_/g, '/'), sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(k + '='.repeat((4 - (k.length % 4)) % 4)), c => c.charCodeAt(0)) });
    await api('/push', 'POST', { sub: sub.toJSON() }); setOn(true);
  });
  const disable = () => act(async () => { const s = await (await navigator.serviceWorker.getRegistration('/sw.js'))?.pushManager.getSubscription(); if (s) { await api('/push/remove', 'POST', { endpoint: s.endpoint }); await s.unsubscribe(); } setOn(false); });
  return <section className="card stack"><h2>{t('إشعارات الموبايل', 'Phone notifications')}</h2><p>{t('يوصلك إشعار لكل طلب جديد، ولكل زبون يحتاجك.', 'Get notified about every new order and every customer who needs you.')}</p>
    {me.demo ? <p className="hint">{t('تشتغل بعد نشر الموقع.', 'Works once the site is online.')}</p> : !me.push_key ? <p className="hint">{t('الإشعارات بعد ما تفعّلت بهذا الموقع.', 'Notifications are not set up on this site yet.')}</p> : apple ? <p className="hint">{t('على الآيفون: اضغط زر المشاركة، بعدين «إضافة إلى الشاشة الرئيسية»، وافتح بيّاع من هناك.', 'On iPhone: tap Share, then “Add to Home Screen”, and open the app from there.')}</p> : !can ? <p className="hint">{t('هذا المتصفح ما يدعم الإشعارات.', 'This browser doesn’t support notifications.')}</p>
      : on ? <div className="row"><span className="tag green">{t('شغالة على هذا الجهاز', 'On for this device')}</span><Btn className="quiet" onClick={disable}>{t('إيقاف', 'Turn off')}</Btn></div> : <Btn className="primary" onClick={enable}>{t('شغّل الإشعارات على هذا الجهاز', 'Turn on for this device')}</Btn>}</section>;
}

/** ---------- Admin: every shop, its plan and payment ---------- */
function Admin() {
  const { t } = useT(), ago = useAgo(), act = useAct(), { reload } = useMe(), d = useData<Row>('/admin/shops'), [q, setQ] = useState(''), [f, setF] = useState('all'), [pick, setPick] = useState<Row | null>(null), [plan, setPlan] = useState('starter'), [n, setN] = useState('1');
  if (!d.data) return <><Head title={t('الإدارة', 'Admin')} /><Loading error={d.error} /></>;
  const { rows, totals: T } = d.data as { rows: Row[]; totals: Row }, name = (p: string) => t(PLANS[p as Plan].name[0], PLANS[p as Plan].name[1]);
  const soon = (r: Row) => !r.over && r.ends_at && r.ends_at - Date.now() < 3 * 864e5;
  const F: Record<string, [string, (r: Row) => boolean]> = { all: [t('الكل', 'All'), () => true], wants: [t('يريدون باقة', 'Want a plan'), r => !!r.wanted], soon: [t('ينتهي قريباً', 'Ending soon'), r => !!soon(r)], over: [t('منتهي', 'Ended'), r => r.over] };
  const shown = rows.filter(r => F[f][1](r) && (!q || [r.name, r.email, r.owner, r.instagram].some(x => x?.toLowerCase().includes(q.toLowerCase())))).slice(0, 200);
  const save = async (b: Row, msg: string) => { if (await act(() => api('/admin/shops/' + pick!.id, 'PATCH', b), msg)) { setPick(null); void d.load(); reload(); } };
  return <><Head title={t('الإدارة', 'Admin')}><input id="shops" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('اسم المتجر أو البريد', 'Shop name or email')} aria-label={t('بحث', 'Search')} style={{ width: 260 }} /></Head>
    <dl className="facts"><div><dt>{t('دخل شهري', 'a month')}</dt><dd dir="ltr">${num(T.monthly)}</dd></div><div><dt>{t('متجر يدفع', 'paying shops')}</dt><dd>{num(T.paying)}</dd></div><div><dt>{t('بالتجربة', 'on trial')}</dt><dd>{num(T.trials)}</dd></div></dl>
    <div className="stack"><div className="tabs">{Object.entries(F).map(([k, [l, fn]]) => <button key={k} aria-pressed={f === k} onClick={() => setF(k)}>{l} {rows.filter(fn).length}</button>)}</div>
      <div className="card">{shown.length ? <table className="products"><thead><tr><th>{t('المتجر', 'Shop')}</th><th>{t('الباقة', 'Plan')}</th><th>{t('الزبائن', 'Customers')}</th><th>{t('طلبات 30 يوم', 'Orders, 30 days')}</th><th></th></tr></thead><tbody>{shown.map(r => <tr key={r.id}><td><strong>{r.name}</strong><div className="mute">{r.email} {r.instagram && <span dir="ltr">@{r.instagram}</span>}</div></td>
        <td><div>{name(r.plan)} {r.suspended ? <span className="tag red">{t('موقوف', 'Suspended')}</span> : r.over ? <span className="tag red">{t('منتهي', 'Ended')}</span> : soon(r) ? <span className="tag red">{t('ينتهي قريباً', 'Ending soon')}</span> : null}</div>{r.wanted && <span className="tag green">{t('يريد', 'Wants')} {name(r.wanted)}</span>}</td>
        <td data-l={t('زبائن:', 'Customers:')}>{num(r.used)} / {num(r.max)}</td><td data-l={t('طلبات:', 'Orders:')}>{num(r.orders)}</td><td><button className="quiet" onClick={() => { setPick(r); setPlan(r.wanted ?? (r.plan === 'trial' ? 'starter' : r.plan)); setN('1'); }}>{t('إدارة', 'Manage')}</button></td></tr>)}</tbody></table> : <Empty title={t('ماكو متاجر هنا', 'No shops here')} />}</div></div>
    {pick && <Dialog title={pick.name} onClose={() => setPick(null)}><div className="form"><p className="mute">{pick.owner}، {pick.email}<br />{t('مسجل', 'Joined')} {ago(pick.created_at)}{pick.ends_at && <>، {t('ينتهي', 'ends')} {new Date(pick.ends_at).toLocaleDateString('en-GB')}</>}</p>
      <div className="pick">{(['starter', 'growth', 'pro'] as const).map(k => <button key={k} aria-pressed={plan === k} onClick={() => setPlan(k)}><span>{name(k)}</span><b dir="ltr">${PLANS[k].usd}</b></button>)}</div>
      <label>{t('كم شهر دفع؟', 'How many months did they pay for?')}<input type="number" min={1} max={24} value={n} onChange={e => setN(e.target.value)} /></label>
      <Btn className="primary" onClick={() => save({ plan, months: n }, t('تفعّلت الباقة', 'Plan is on'))}>{t(`استلمت $${PLANS[plan as Plan].usd * (Number(n) || 1)}، فعّل الباقة`, `Received $${PLANS[plan as Plan].usd * (Number(n) || 1)}, turn on the plan`)}</Btn>
      <div className="row">{pick.plan === 'trial' && <Btn onClick={() => save({ plan: 'trial', days: 7 }, t('انضافت 7 أيام', 'Added 7 days'))}>{t('7 أيام تجربة زيادة', 'Add 7 trial days')}</Btn>}<Btn className="danger" onClick={() => save({ suspended: !pick.suspended }, t('انحفظ', 'Saved'))}>{pick.suspended ? t('إلغاء الإيقاف', 'Resume shop') : t('إيقاف المتجر', 'Suspend shop')}</Btn></div></div></Dialog>}</>;
}
