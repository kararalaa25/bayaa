/** Orders, by status. */
import { useState } from 'react';
import { type Row } from '../../server/types';
import { ICON, useT, useData, useMe, Loading, Empty } from '../lib';
import { Head } from '../components/common';
import { STATUS, OrderSlip } from '../components/OrderSlip';

export function Orders() {
  const { t } = useT(),
    { reload } = useMe(),
    d = useData<Row[]>('/orders', 10000),
    [f, setF] = useState('new'),
    [q, setQ] = useState('');
  if (!d.data) return <Loading error={d.error} />;
  const rows = d.data.filter(o =>
    q ? [o.name, o.phone, String(o.num)].some(x => x.includes(q)) : o.status === f,
  );
  return (
    <>
      <Head title={t('الطلبات', 'Orders')}>
        <input
          id="find"
          type="search"
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder={t('اسم، رقم موبايل، أو رقم الطلب', 'Name, phone or order number')}
          aria-label={t('بحث', 'Search')}
          style={{ width: 270 }}
        />
      </Head>
      <div className="stack">
        <div className="tabs">
          {Object.entries(STATUS).map(([k, n]) => (
            <button
              key={k}
              aria-pressed={!q && f === k}
              onClick={() => {
                setQ('');
                setF(k);
              }}
            >
              {t(...n)} {d.data!.filter(o => o.status === k).length}
            </button>
          ))}
        </div>
        {rows.length ? (
          <div className="slips">
            {rows.map(o => (
              <OrderSlip
                key={o.id + o.status}
                o={o}
                chat
                done={() => {
                  void d.load();
                  reload();
                }}
              />
            ))}
          </div>
        ) : (
          <Empty icon={ICON.book} title={t('ماكو طلبات هنا', 'No orders here')} />
        )}
      </div>
    </>
  );
}
