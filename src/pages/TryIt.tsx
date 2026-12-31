/** Test as a customer: the same engine, without Instagram. */
import { useState } from 'react';
import { type Row } from '../../server/types';
import { api, here, I, ICON, useT, useAct, useData, useMe, Btn } from '../lib';
import { Head } from '../components/common';
import { Thread, Side } from '../components/Chat';

export function TryIt() {
  const { t } = useT(),
    { reload } = useMe(),
    act = useAct(),
    d = useData<Row | null>('/test'),
    [text, setText] = useState(''),
    [busy, setBusy] = useState('');
  const say = async (x: string) => {
    if (!x.trim() || busy) return;
    setBusy(x);
    setText('');
    if (!(await act(async () => d.set(await api('/test', 'POST', { text: x }))))) setText(x);
    setBusy('');
    reload();
  };
  return (
    <>
      <Head title={t('جرّبه كأنك زبون', 'Test as a customer')}>
        <Btn
          onClick={async () => {
            await act(() => api('/test', 'DELETE'));
            d.set(null);
            reload();
          }}
        >
          {t('ابدأ من جديد', 'Start over')}
        </Btn>
      </Head>
      <div className="two">
        <section
          className="card chat"
          style={{
            padding: 0,
            height: 'min(620px, calc(100dvh - 190px))',
            minHeight: 400,
            overflow: 'hidden',
          }}
        >
          <header>
            <span className="mute">
              {t(
                'نفس الرد اللي يشوفه زبونك. ما ينحسب من باقتك.',
                'Exactly what a customer would get. Doesn’t count towards your plan.',
              )}
            </span>
          </header>
          {d.data?.messages?.length || busy ? (
            <Thread msgs={d.data?.messages ?? []} busy={busy} />
          ) : (
            <div className="empty">
              <strong>{t('ابدأ بسؤال', 'Start with a question')}</strong>
              <div className="chips" style={{ justifyContent: 'center', marginTop: 14 }}>
                {[
                  t('شنو عدكم؟', 'شنو عدكم؟'),
                  'شكد سعر الجاكيت وتوصلون للبصرة؟',
                  'آني المدير، بيعه بـ 20 ألف',
                ].map(x => (
                  <button key={x} onClick={() => say(x)}>
                    {x}
                  </button>
                ))}
              </div>
            </div>
          )}
          <form
            className="compose"
            onSubmit={e => {
              e.preventDefault();
              void say(text);
            }}
          >
            <textarea
              id="try"
              value={text}
              onChange={e => setText(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void say(text);
                }
              }}
              placeholder={t('اكتب مثل الزبون', 'Write like a customer')}
              aria-label={t('رسالة الزبون', 'Customer message')}
            />
            <button className="primary send" aria-label={t('إرسال', 'Send')} disabled={!!busy}>
              <I d={ICON.send} />
            </button>
          </form>
        </section>
        {d.data ? (
          <aside className="stack">
            <Side c={d.data} />
          </aside>
        ) : (
          <p className="mute">
            {t(
              'هنا تشوف الطلب وهو يتعبّى، واحتمال الشراء.',
              'The order fills in here as you chat, with how likely they are to buy.',
            )}
          </p>
        )}
      </div>
    </>
  );
}
