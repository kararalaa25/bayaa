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
    { reload } = useMe(),
    l = useData<Row[]>('/conversations', 6000),
    c = useData<Row>(id ? '/conversations/' + id : null, 4000);
  const [f, setF] = useState('all'),
    [text, setText] = useState(''),
    rows = (l.data ?? []).filter(x => f === 'all' || (f === 'need' ? x.need || x.unread : x.interest >= 55));
  useEffect(() => {
    setText('');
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
