/** Sales and conversation numbers. */
import { useState, type ReactNode } from 'react';
import { GOVS, type Row } from '../../server/types';
import { useT, useData, num, Money, Loading, Empty } from '../lib';
import { Head } from '../components/common';

export function Insights() {
  const { t } = useT(),
    [days, setDays] = useState(30),
    { data: d, error } = useData<Row>('/insights?days=' + days);
  const tabs = (
    <div className="tabs">
      {[7, 30].map(n => (
        <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>
          {t(`آخر ${n} يوم`, `Last ${n} days`)}
        </button>
      ))}
    </div>
  );
  if (!d)
    return (
      <>
        <Head title={t('الأرقام', 'Insights')}>{tabs}</Head>
        <Loading error={error} />
      </>
    );
  const max = Math.max(1, ...d.series.map((x: Row) => x.revenue)),
    diff = d.revenue_before ? Math.round((100 * (d.revenue - d.revenue_before)) / d.revenue_before) : null;
  const peak = d.hours.indexOf(Math.max(...d.hours)),
    any = d.hours.some((x: number) => x);
  const Bars = ({ rows }: { rows: [string, number, ReactNode][] }) => (
    <ul className="bars">
      {rows.map(([n, v, l]) => (
        <li key={n}>
          <span>{n}</span>
          <span>{l}</span>
          <i
            style={{ '--v': (100 * v) / Math.max(1, ...rows.map(r => r[1])) + '%' } as React.CSSProperties}
          />
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <Head title={t('الأرقام', 'Insights')}>{tabs}</Head>
      <div className="stack" style={{ gap: 20 }}>
        <section className="card">
          <header>
            <div>
              <h2>{t('المبيعات المقبولة', 'Accepted sales')}</h2>
              <p style={{ fontSize: 26 }}>
                <Money n={d.revenue} />
              </p>
              <p className="mute">
                {t(`${d.orders} طلب`, `${d.orders} orders`)}
                {diff !== null &&
                  ` · ${diff >= 0 ? '+' : ''}${diff}% ${t('عن الفترة السابقة', 'on the previous period')}`}
              </p>
            </div>
          </header>
          <div className="chart" role="img" aria-label={t('المبيعات حسب اليوم', 'Sales by day')}>
            {d.series.map((x: Row) => (
              <i
                key={x.d}
                className={x.revenue === max ? 'top' : ''}
                title={`${x.d}: ${num(x.revenue)}`}
                style={{ '--v': (100 * x.revenue) / max + '%' } as React.CSSProperties}
              />
            ))}
          </div>
          <div className="row between hint">
            <span dir="ltr">{d.series[0].d}</span>
            <span>
              {t('أعلى يوم', 'Best day')}: {num(max)}
            </span>
            <span dir="ltr">{d.series.at(-1).d}</span>
          </div>
        </section>
        <section className="sect">
          <h2>{t('من الرسالة إلى الطلب', 'From message to order')}</h2>
          <ul className="funnel">
            {[
              ['chats', t('راسلوك', 'messaged')],
              ['interested', t('مهتمين', 'interested')],
              ['ordered', t('طلبوا', 'ordered')],
              ['accepted', t('انقبلت طلباتهم', 'accepted')],
            ].map(([k, l]) => (
              <li key={k}>
                <b>{num(d.funnel[k])}</b>
                <small>
                  {l}
                  {k !== 'chats' &&
                    d.funnel.chats > 0 &&
                    ` · ${Math.round((100 * d.funnel[k]) / d.funnel.chats)}%`}
                </small>
              </li>
            ))}
          </ul>
        </section>
        <div className="two" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,300px),1fr))' }}>
          <section className="card">
            <h2>{t('الأكثر مبيعاً', 'Best sellers')}</h2>
            {d.products.length ? (
              <Bars rows={d.products.map((p: Row) => [p.name, p.revenue, num(p.revenue)])} />
            ) : (
              <Empty title={t('بعد ماكو', 'None yet')} />
            )}
          </section>
          <section className="card">
            <h2>{t('وين زبائنك', 'Where customers are')}</h2>
            {d.govs.length ? (
              <Bars
                rows={d.govs.map(([g, n]: [string, number]) => [
                  t(g, GOVS.find(x => x[0] === g)?.[1] ?? g),
                  n,
                  num(n),
                ])}
              />
            ) : (
              <Empty title={t('بعد ماكو', 'None yet')} />
            )}
          </section>
          <section className="card stack">
            <h2>{t('الرد الآلي', 'The AI')}</h2>
            <p>
              {d.ai_share === null
                ? t('بعد ماكو ردود.', 'No replies yet.')
                : t(`كتب ${d.ai_share}% من كل الردود.`, `It wrote ${d.ai_share}% of all replies.`)}
            </p>
            <p>
              {t(
                `سألك ${d.unknown} مرة عن شي ما يعرفه.`,
                `It asked you about something it didn’t know ${d.unknown} times.`,
              )}
            </p>
            {any && <p>{t(`أكثر وقت يراسلونك: الساعة ${peak}:00`, `Busiest hour: ${peak}:00`)}</p>}
          </section>
        </div>
      </div>
    </>
  );
}
