/** Today: only what needs a decision. */
import { useState } from 'react';
import { type Row } from '../../server/types';
import { api, here, Link, ICON, useT, useAct, num, Money, useAgo, useMe, Loading, Empty, Btn } from '../lib';
import { NEED, who, Head } from '../components/common';
import { OrderSlip } from '../components/OrderSlip';

function Ask({ q, done }: { q: Row; done: () => void }) {
  const { t } = useT(),
    act = useAct(),
    [a, set] = useState('');
  return (
    <form
      className="need"
      onSubmit={async e => {
        e.preventDefault();
        if (
          await act(
            () => api(`/questions/${q.id}/answer`, 'POST', { answer: a }),
            t(
              'انحفظ الجواب وانرسل للزبون إذا المحادثة مفتوحة',
              'Saved, and sent to the customer if the chat is still open',
            ),
          )
        )
          done();
      }}
    >
      <strong>{q.question}</strong>
      <textarea
        value={a}
        onChange={e => set(e.target.value)}
        placeholder={t('جاوب مرة وحدة، ويحفظه', 'Answer once and it is remembered')}
        aria-label={t('الجواب', 'Answer')}
        required
      />
      <div className="row">
        <button className="primary">{t('إرسال وحفظ', 'Send and remember')}</button>
        <button
          type="button"
          className="quiet"
          onClick={async () => {
            await act(() => api('/questions/' + q.id, 'DELETE'));
            done();
          }}
        >
          {t('تجاهل', 'Ignore')}
        </button>
      </div>
    </form>
  );
}

export function Today({ data: d, error }: { data: Row | null; error: string }) {
  const { t } = useT(),
    { me, reload } = useMe(),
    act = useAct(),
    ago = useAgo();
  if (!d) return <Loading error={error} />;
  const s = me.setup,
    steps: [string, string, string][] = [
      ['products', t('أضف منتجاتك', 'Add your products'), '/app/products'],
      ['delivery', t('حدد أجور التوصيل', 'Set delivery fees'), '/app/brain'],
      ['payment', t('اكتب طرق الدفع', 'Add payment methods'), '/app/brain'],
      ['returns', t('اكتب سياسة الاستبدال', 'Add your returns policy'), '/app/brain'],
      ['test', t('جرّبه كأنك زبون', 'Test it as a customer'), '/app/try'],
      ['instagram', t('اربط إنستغرام', 'Connect Instagram'), '/app/settings'],
      [
        'whatsapp',
        t('أضف رقم واتساب لإشعارات الطلبات', 'Add WhatsApp number for order alerts'),
        '/app/settings',
      ],
    ];
  const left = steps.filter(x => !s[x[0]]),
    clear = !d.orders.length && !d.needs.length && !d.questions.length && !d.followups.length;
  return (
    <>
      <Head title={t('اليوم', 'Today')}>
        <Link to="/app/try" className="btn">
          {t('جرّبه كزبون', 'Test as a customer')}
        </Link>
      </Head>
      <dl className="facts">
        <div>
          <dt>{t('زبون راسلك اليوم', 'customers today')}</dt>
          <dd>{num(d.stats.chats)}</dd>
        </div>
        <div>
          <dt>{t('طلب اليوم', 'orders today')}</dt>
          <dd>{num(d.stats.orders)}</dd>
        </div>
        <div>
          <dt>{t('مبيعات مقبولة اليوم', 'accepted sales today')}</dt>
          <dd>
            <Money n={d.stats.revenue} />
          </dd>
        </div>
      </dl>
      <div className="two">
        <div className="stack" style={{ gap: 28 }}>
          {clear && left.length < 3 && (
            <div className="card">
              <Empty icon={ICON.book} title={t('ماكو شي ينتظرك', 'Nothing is waiting for you')}>
                <p>
                  {t('الطلبات والأسئلة الجديدة تظهر هنا.', 'New orders and questions will show up here.')}
                </p>
              </Empty>
            </div>
          )}
          {d.orders.length > 0 && (
            <section className="sect">
              <h2>
                {t('طلبات تنتظر قبولك', 'Orders to accept')} <span>{d.orders.length}</span>
              </h2>
              <div className="slips">
                {d.orders.map((o: Row) => (
                  <OrderSlip key={o.id} o={o} done={reload} />
                ))}
              </div>
            </section>
          )}
          {clear && left.length >= 3 && <Setup steps={steps} />}
        </div>
        <div className="stack" style={{ gap: 28 }}>
          {d.needs.length > 0 && (
            <section className="sect">
              <h2>
                {t('يحتاجك إنت', 'Needs you')} <span>{d.needs.length}</span>
              </h2>
              {d.needs.map((c: Row) => (
                <div className="need hot" key={c.id}>
                  <div className="row between">
                    <strong>{who(c.customer, t)}</strong>
                    <span className="mute">{ago(c.last_at)}</span>
                  </div>
                  <p>
                    {t(...NEED[c.need])}: {c.last_text}
                  </p>
                  <Link to={'/app/inbox/' + c.id} className="btn">
                    {t('افتح المحادثة', 'Open chat')}
                  </Link>
                </div>
              ))}
            </section>
          )}
          {d.questions.length > 0 && (
            <section className="sect">
              <h2>
                {t('أسئلة ما يعرف جوابها', 'Questions it can’t answer')} <span>{d.questions.length}</span>
              </h2>
              {d.questions.map((q: Row) => (
                <Ask key={q.id} q={q} done={reload} />
              ))}
            </section>
          )}
          {d.followups.length > 0 && (
            <section className="sect">
              <h2>{t('تذكير مقترح', 'Suggested follow-ups')}</h2>
              {d.followups.map((f: Row) => (
                <div className="need" key={f.id}>
                  <strong>{who(f.customer, t)}</strong>
                  <p>{f.text}</p>
                  <div className="row">
                    <Btn
                      className="primary"
                      onClick={async () => {
                        await act(
                          () => api('/followups/' + f.id, 'POST', { send: true }),
                          t('انرسل', 'Sent'),
                        );
                        reload();
                      }}
                    >
                      {t('إرسال', 'Send')}
                    </Btn>
                    <button
                      className="quiet"
                      onClick={async () => {
                        await act(() => api('/followups/' + f.id, 'POST', {}));
                        reload();
                      }}
                    >
                      {t('لا ترسله', 'Don’t send')}
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}
          {left.length > 0 && !(clear && left.length >= 3) && <Setup steps={steps} />}
        </div>
      </div>
    </>
  );
}

function Setup({ steps }: { steps: [string, string, string][] }) {
  const { t } = useT(),
    { me } = useMe(),
    n = steps.filter(s => me.setup[s[0]]).length;
  return (
    <section className="card">
      <header>
        <h2>{t('تجهيز المتجر', 'Shop setup')}</h2>
        <span className="mute">{t(`${n} من ${steps.length}`, `${n} of ${steps.length}`)}</span>
      </header>
      <div className="meter setup-bar" aria-hidden>
        <i style={{ width: (100 * n) / steps.length + '%' }} />
      </div>
      <ul className="setup">
        {steps.map(([k, label, to]) => (
          <li key={k} className={me.setup[k] ? 'ok' : ''}>
            {label}
            {!me.setup[k] && <Link to={to}>{t('افتح', 'Open')}</Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}
