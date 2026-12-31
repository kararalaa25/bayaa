/** The message list and the customer panel beside it. */
import { useEffect, useRef } from 'react';
import { type Row } from '../../server/types';
import { useT, useMe, Slip } from '../lib';
import { who } from '../components/common';
import { OrderSlip } from '../components/OrderSlip';

export function Thread({ msgs, busy }: { msgs: Row[]; busy?: string }) {
  const r = useRef<HTMLDivElement>(null),
    { t } = useT();
  useEffect(() => {
    r.current?.scrollTo(0, r.current.scrollHeight);
  }, [msgs.length, busy]);
  return (
    <div className="msgs" ref={r}>
      {msgs.map(m => (
        <div key={m.id} className={`msg ${m.sender} ${m.status}`}>
          {m.image && /^https:/.test(m.image) && (
            <img src={m.image} alt={t('صورة من الزبون', 'Photo from the customer')} />
          )}
          {m.status === 'deleted' ? t('رسالة محذوفة', 'Deleted message') : m.text}
          {m.sender === 'owner' && <small>{t('منك', 'From you')}</small>}
          {m.status === 'failed' && <small>{t('ما انرسلت', 'Not sent')}</small>}
        </div>
      ))}
      {busy && (
        <>
          <div className="msg customer">{busy}</div>
          <div className="msg ai dots" aria-label={t('يكتب', 'Typing')}>
            <i />
            <i />
            <i />
          </div>
        </>
      )}
    </div>
  );
}

export function Side({ c }: { c: Row }) {
  const { t } = useT(),
    { reload } = useMe();
  return (
    <>
      <div>
        <h2>{who(c.customer, t)}</h2>
        {c.customer?.phone && (
          <a href={'tel:' + c.customer.phone} dir="ltr">
            {c.customer.phone}
          </a>
        )}
        <p className="mute">{[c.customer?.governorate, c.customer?.address].filter(Boolean).join('، ')}</p>
      </div>
      <div>
        <strong>
          {t('احتمال الشراء', 'Likely to buy')} {c.interest}%
        </strong>
        <div className="heat" style={{ '--v': c.interest + '%' } as React.CSSProperties}>
          <i style={{ width: '100%' }} />
        </div>
        <p className="mute">{c.interest_reason}</p>
      </div>
      {c.draft?.items?.length > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          <strong>{t('طلب قيد التجهيز', 'Order being filled in')}</strong>
          <Slip o={{ ...c.draft, delivery: c.draft.fee }} />
        </div>
      )}
      {c.orders.map((o: Row) => (
        <OrderSlip key={o.id + o.status} o={o} done={reload} />
      ))}
    </>
  );
}
