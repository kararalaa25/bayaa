/** Inbox: every chat, with a switch to take over from the AI. */
import { useEffect, useState } from 'react';
import { type Row } from '../../server/types';
import { api, go, I, ICON, useT, useAct, useData, useAgo, useMe, Loading, Empty, Switch } from '../lib';
import { NEED, who, Head } from '../components/common';
import { Thread, Side } from '../components/Chat';

export function Inbox({ id }: { id?: string }) {
  const { t } = useT(),
    ago = useAgo(),
    act = useAct(),
    { me, reload } = useMe(),
    l = useData<Row[]>('/conversations', 6000),
    c = useData<Row>(id ? '/conversations/' + id : null, 4000),
    prods = useData<Row[]>('/products');
  const [f, setF] = useState('all'),
    [text, setText] = useState(''),
    [tools, setTools] = useState(false),
    [note, setNote] = useState(''),
    rows = (l.data ?? []).filter(x => f === 'all' || (f === 'need' ? x.need || x.unread : x.interest >= 55));
  useEffect(() => {
    setText('');
    setTools(false);
    setNote('');
    if (id) void api('/conversations/' + id, 'PATCH', { read: true }).then(l.load, () => {});
  }, [id]);
  const v = c.data,
    closed = v && v.channel !== 'test' && Date.now() > v.closes_at;
  return (
    <>
      <Head title={t('الرسائل', 'Inbox')}>
        <div className="tabs">
          {[
            ['all', t('الكل', 'All')],
            ['need', t('تحتاجني', 'Needs me')],
            ['hot', t('قريب يشتري', 'Close to buying')],
          ].map(([k, n]) => (
            <button key={k} aria-pressed={f === k} onClick={() => setF(k)}>
              {n}
            </button>
          ))}
        </div>
      </Head>
      <div className={'inbox' + (id ? ' open' : '')}>
        <div className="threads">
          {!l.data ? (
            <Loading error={l.error} />
          ) : !rows.length ? (
            <Empty title={t('ماكو محادثات هنا', 'No chats here')} />
          ) : (
            rows.map(x => (
              <button
                key={x.id}
                className={x.unread ? 'unread' : ''}
                aria-current={x.id === id || undefined}
                onClick={() => go('/app/inbox/' + x.id)}
              >
                <span className="face" aria-hidden>
                  {who(x.customer, t).replace('@', '')[0]?.toUpperCase()}
                </span>
                <b>{who(x.customer, t)}</b>
                <time>{ago(x.last_at)}</time>
                <span className="last">{x.last_text}</span>
                <span className="heat" style={{ '--v': x.interest + '%' } as React.CSSProperties}>
                  <i />
                  {x.need ? (
                    <span className="hot">{t(...NEED[x.need])}</span>
                  ) : x.ai_on ? (
                    x.interest_reason
                  ) : (
                    t('إنت ترد', 'You’re replying')
                  )}
                </span>
              </button>
            ))
          )}
        </div>
        {!id ? (
          <Empty icon={ICON.chat} title={t('اختار محادثة', 'Choose a chat')} />
        ) : !v ? (
          <Loading error={c.error} />
        ) : (
          <section className="chat">
            <header>
              <button className="quiet back" onClick={() => go('/app/inbox')}>
                {t('رجوع', 'Back')}
              </button>
              <strong className="grow">{who(v.customer, t)}</strong>
              {!me.shop.ai_on && (
                <Switch
                  on={!!v.force_ai}
                  label={v.force_ai ? t('شغال للتجربة', 'Test AI on') : t('تشغيل للتجربة', 'Test AI here')}
                  set={async on => {
                    await act(() => api('/conversations/' + id, 'PATCH', { force_ai: on }));
                    void c.load();
                    void l.load();
                  }}
                />
              )}
              <Switch
                on={v.ai_on}
                label={v.ai_on ? t('يرد آلياً', 'AI replies') : t('إنت ترد', 'You reply')}
                set={async on => {
                  await act(() => api('/conversations/' + id, 'PATCH', { ai_on: on }));
                  void c.load();
                  reload();
                }}
              />
            </header>
            <Thread msgs={v.messages} />
            {note && (
              <div className="ai-note">
                <span>{note}</span>
                <button type="button" className="quiet" onClick={() => setNote('')}>
                  ×
                </button>
              </div>
            )}
            {tools && (
              <div className="ai-tools">
                <button
                  type="button"
                  onClick={() => {
                    const name = who(v.customer, t);
                    setText(
                      v.draft
                        ? t(
                            `هلا ${name}، نكمل لك الطلب؟ بس دزلي العنوان ورقم الموبايل وأثبته إلك 🌷`,
                            `Hi ${name}, ready to finish your order? Just send your address and mobile.`,
                          )
                        : t(
                            `هلا ${name}، تدلل! شلون أگدر أساعدك اليوم؟`,
                            `Hi ${name}, happy to help! What are you looking for?`,
                          ),
                    );
                    setTools(false);
                  }}
                >
                  <I d={ICON.chat} />
                  {t('رد ذكي', 'Smart Reply')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cur = text.trim();
                    setText(
                      cur
                        ? cur.replace(/تدلل|هلا بيك|يا غالي/g, 'أهلاً وسهلاً بك')
                        : t('أهلاً وسهلاً بك، كيف يمكننا مساعدتك؟', 'Hello, how can we help you today?'),
                    );
                    setTools(false);
                  }}
                >
                  <I d="M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4" />
                  {t('تعديل اللهجة', 'Tone Adjustment')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setText(
                      t(
                        'مرحبا، حبيت أتأكد إذا بعدك تحب تحجز الطلب؟ المتوفر حالياً جاهز للتوصيل 🌷',
                        'Hi! Just checking if you still want to reserve your order — stock is ready to ship.',
                      ),
                    );
                    setTools(false);
                  }}
                >
                  <I d="M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />
                  {t('اقتراح متابعة', 'Follow-Up')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const lastCust =
                      [...v.messages].reverse().find((m: Row) => m.sender === 'customer')?.text ?? '';
                    const ord = v.orders?.[0]
                      ? t(` · آخر طلب #${v.orders[0].num}`, ` · Last order #${v.orders[0].num}`)
                      : '';
                    setNote(
                      t(
                        `الاهتمام: ${v.interest}% (${v.interest_reason || '—'})${ord}${lastCust ? ` · آخر سؤال: «${lastCust.slice(0, 60)}»` : ''}`,
                        `Interest: ${v.interest}% (${v.interest_reason || '—'})${ord}${lastCust ? ` · Last: "${lastCust.slice(0, 60)}"` : ''}`,
                      ),
                    );
                    setTools(false);
                  }}
                >
                  <I d="M5 5h14M5 10h10M5 15h14M5 20h7" />
                  {t('تلخيص المحادثة', 'Summarize')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const withImg = (prods.data ?? []).find(p => p.images?.length);
                    setNote(
                      withImg
                        ? t(
                            `الصور المتوفرة لـ «${withImg.name}»: ${withImg.images.length} صور (تندز تلقائياً من يسأل الزبون عنها).`,
                            `${withImg.images.length} saved photos for "${withImg.name}" (sent automatically when asked).`,
                          )
                        : t(
                            'ماكو صور مضافة للمنتجات بعد — أضفها من صفحة المنتجات.',
                            'No product photos yet — add them on the Products page.',
                          ),
                    );
                    setTools(false);
                  }}
                >
                  <I d="M4 6h16v12H4zM8 14l3-3 4 4 3-3" />
                  {t('المرفقات المقترحة', 'Attachments')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const o = v.orders?.[0];
                    setText(
                      o
                        ? t(
                            `تحديث طلبك رقم ${o.num}: الحالة الحالية «${o.status}» والمجموع ${o.total.toLocaleString('en-US')} د.ع.`,
                            `Order #${o.num} update: status is "${o.status}", total ${o.total.toLocaleString('en-US')} IQD.`,
                          )
                        : t('طلبك قيد المراجعة والتجهيز حالياً 🌷', 'Your order is being reviewed now.'),
                    );
                    setTools(false);
                  }}
                >
                  <I d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5" />
                  {t('تحديث حالة الطلب', 'Status Update')}
                </button>
              </div>
            )}
            <form
              className="compose"
              onSubmit={async e => {
                e.preventDefault();
                if (text.trim() && (await act(() => api(`/conversations/${id}/reply`, 'POST', { text })))) {
                  setText('');
                  void c.load();
                  void l.load();
                  reload();
                }
              }}
            >
              <textarea
                id="reply"
                value={text}
                onChange={e => setText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={
                  closed
                    ? t(
                        'مرت 24 ساعة على آخر رسالة، قد يرفض إنستغرام الرد',
                        'Over 24 hours since their last message; Instagram may refuse',
                      )
                    : t('اكتب ردك هنا… (Enter للإرسال)', 'Write your reply… (Enter to send)')
                }
                aria-label={t('ردك', 'Your reply')}
              />
              <button
                type="button"
                className={'quiet ai-btn' + (tools ? ' on' : '')}
                aria-label={t('أدوات الذكاء', 'AI tools')}
                title={t('أدوات الذكاء', 'AI tools')}
                onClick={() => setTools(x => !x)}
              >
                <I d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
              </button>
              <button className="primary send" aria-label={t('إرسال', 'Send')}>
                <I d={ICON.send} />
              </button>
            </form>
          </section>
        )}
        {v && (
          <aside className="about">
            <Side c={v} />
          </aside>
        )}
      </div>
    </>
  );
}
