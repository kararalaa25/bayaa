/** Admin: every shop, its plan and payment. Only for ADMIN_EMAILS. */
import { useState } from 'react';
import { PLANS, type Plan, type Row } from '../../server/types';
import { api, useT, useAct, useData, num, useAgo, useMe, Loading, Empty, Btn, Dialog } from '../lib';
import { Head } from '../components/common';

/** ---------- Admin: every shop, its plan and payment ---------- */
export function Admin() {
  const { t } = useT(),
    ago = useAgo(),
    act = useAct(),
    { reload } = useMe(),
    d = useData<Row>('/admin/shops'),
    [q, setQ] = useState(''),
    [f, setF] = useState('all'),
    [pick, setPick] = useState<Row | null>(null),
    [plan, setPlan] = useState('starter'),
    [n, setN] = useState('1');
  if (!d.data)
    return (
      <>
        <Head title={t('الإدارة', 'Admin')} />
        <Loading error={d.error} />
      </>
    );
  const { rows, totals: T } = d.data as { rows: Row[]; totals: Row },
    name = (p: string) => t(PLANS[p as Plan].name[0], PLANS[p as Plan].name[1]);
  const soon = (r: Row) => !r.over && r.ends_at && r.ends_at - Date.now() < 3 * 864e5;
  const F: Record<string, [string, (r: Row) => boolean]> = {
    all: [t('الكل', 'All'), () => true],
    wants: [t('يريدون باقة', 'Want a plan'), r => !!r.wanted],
    soon: [t('ينتهي قريباً', 'Ending soon'), r => !!soon(r)],
    over: [t('منتهي', 'Ended'), r => r.over],
  };
  const shown = rows
    .filter(
      r =>
        F[f][1](r) &&
        (!q || [r.name, r.email, r.owner, r.instagram].some(x => x?.toLowerCase().includes(q.toLowerCase()))),
    )
    .slice(0, 200);
  const save = async (b: Row, msg: string) => {
    if (await act(() => api('/admin/shops/' + pick!.id, 'PATCH', b), msg)) {
      setPick(null);
      void d.load();
      reload();
    }
  };
  return (
    <>
      <Head title={t('الإدارة', 'Admin')}>
        <input
          id="shops"
          type="search"
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder={t('اسم المتجر أو البريد', 'Shop name or email')}
          aria-label={t('بحث', 'Search')}
          style={{ width: 260 }}
        />
      </Head>
      <dl className="facts">
        <div>
          <dt>{t('دخل شهري', 'a month')}</dt>
          <dd dir="ltr">${num(T.monthly)}</dd>
        </div>
        <div>
          <dt>{t('متجر يدفع', 'paying shops')}</dt>
          <dd>{num(T.paying)}</dd>
        </div>
        <div>
          <dt>{t('بالتجربة', 'on trial')}</dt>
          <dd>{num(T.trials)}</dd>
        </div>
      </dl>
      <div className="stack">
        <div className="tabs">
          {Object.entries(F).map(([k, [l, fn]]) => (
            <button key={k} aria-pressed={f === k} onClick={() => setF(k)}>
              {l} {rows.filter(fn).length}
            </button>
          ))}
        </div>
        <div className="card">
          {shown.length ? (
            <table className="products">
              <thead>
                <tr>
                  <th>{t('المتجر', 'Shop')}</th>
                  <th>{t('الباقة', 'Plan')}</th>
                  <th>{t('الزبائن', 'Customers')}</th>
                  <th>{t('طلبات 30 يوم', 'Orders, 30 days')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.name}</strong>
                      <div className="mute">
                        {r.email} {r.instagram && <span dir="ltr">@{r.instagram}</span>}
                      </div>
                    </td>
                    <td>
                      <div>
                        {name(r.plan)}{' '}
                        {r.suspended ? (
                          <span className="tag red">{t('موقوف', 'Suspended')}</span>
                        ) : r.over ? (
                          <span className="tag red">{t('منتهي', 'Ended')}</span>
                        ) : soon(r) ? (
                          <span className="tag red">{t('ينتهي قريباً', 'Ending soon')}</span>
                        ) : null}
                      </div>
                      {r.wanted && (
                        <span className="tag green">
                          {t('يريد', 'Wants')} {name(r.wanted)}
                        </span>
                      )}
                    </td>
                    <td data-l={t('زبائن:', 'Customers:')}>
                      {num(r.used)} / {num(r.max)}
                    </td>
                    <td data-l={t('طلبات:', 'Orders:')}>{num(r.orders)}</td>
                    <td>
                      <button
                        className="quiet"
                        onClick={() => {
                          setPick(r);
                          setPlan(r.wanted ?? (r.plan === 'trial' ? 'starter' : r.plan));
                          setN('1');
                        }}
                      >
                        {t('إدارة', 'Manage')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty title={t('ماكو متاجر هنا', 'No shops here')} />
          )}
        </div>
      </div>
      {pick && (
        <Dialog title={pick.name} onClose={() => setPick(null)}>
          <div className="form">
            <p className="mute">
              {pick.owner}، {pick.email}
              <br />
              {t('مسجل', 'Joined')} {ago(pick.created_at)}
              {pick.ends_at && (
                <>
                  ، {t('ينتهي', 'ends')} {new Date(pick.ends_at).toLocaleDateString('en-GB')}
                </>
              )}
            </p>
            <div className="pick">
              {(['starter', 'growth', 'pro'] as const).map(k => (
                <button key={k} aria-pressed={plan === k} onClick={() => setPlan(k)}>
                  <span>{name(k)}</span>
                  <b dir="ltr">${PLANS[k].usd}</b>
                </button>
              ))}
            </div>
            <label>
              {t('كم شهر دفع؟', 'How many months did they pay for?')}
              <input type="number" min={1} max={24} value={n} onChange={e => setN(e.target.value)} />
            </label>
            <Btn
              className="primary"
              onClick={() => save({ plan, months: n }, t('تفعّلت الباقة', 'Plan is on'))}
            >
              {t(
                `استلمت $${PLANS[plan as Plan].usd * (Number(n) || 1)}، فعّل الباقة`,
                `Received $${PLANS[plan as Plan].usd * (Number(n) || 1)}, turn on the plan`,
              )}
            </Btn>
            <div className="row">
              {pick.plan === 'trial' && (
                <Btn onClick={() => save({ plan: 'trial', days: 7 }, t('انضافت 7 أيام', 'Added 7 days'))}>
                  {t('7 أيام تجربة زيادة', 'Add 7 trial days')}
                </Btn>
              )}
              <Btn
                className="danger"
                onClick={() => save({ suspended: !pick.suspended }, t('انحفظ', 'Saved'))}
              >
                {pick.suspended ? t('إلغاء الإيقاف', 'Resume shop') : t('إيقاف المتجر', 'Suspend shop')}
              </Btn>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
