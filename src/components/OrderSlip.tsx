/** The order slip with its buttons: accept, reject, ship, deliver, return. */
import { useState } from 'react';
import { type Row } from '../../server/types';
import { api, Link, I, ICON, useT, useToast, useAct, num, Btn, Slip } from '../lib';
import { Paste } from '../pages/Products';

export const STATUS: Record<string, [string, string]> = {
  new: ['جديد', 'New'],
  accepted: ['مقبول', 'Accepted'],
  shipped: ['بالتوصيل', 'Shipped'],
  delivered: ['تسلّم', 'Delivered'],
  rejected: ['مرفوض', 'Rejected'],
  returned: ['راجع', 'Returned'],
};

const copyText = (o: Row) =>
  `طلب ${o.num}\n${o.items.map((i: Row) => `${i.name}${i.variant ? ` (${i.variant})` : ''} × ${i.qty}`).join('\n')}\nالمبلغ: ${num(o.total)} د.ع\n${o.name} ${o.phone}\n${o.governorate}، ${o.address}`;

/** An order you can act on. Accepting stamps it, then it tears off the pad. */
export function OrderSlip({ o, done, chat }: { o: Row; done: () => void; chat?: boolean }) {
  const { t } = useT(),
    act = useAct(),
    toast = useToast(),
    [no, setNo] = useState(false),
    [note, setNote] = useState(''),
    [hit, setHit] = useState(''),
    [gone, setGone] = useState(false);
  const move = async (status: string, msg: string) => {
    if (
      !(await act(async () => {
        const r = await api(`/orders/${o.id}/move`, 'POST', { status, note });
        if (!r.told)
          toast(
            t(
              'تغيّر الطلب، بس الرسالة ما وصلت للزبون. اتصل بيه.',
              'The order changed, but the message didn’t reach the customer. Please call them.',
            ),
            true,
          );
        else toast(msg);
      }))
    )
      return done();
    setHit(status);
    setTimeout(() => setGone(true), 950);
    setTimeout(done, 1350);
  };
  return (
    <Slip
      o={{ ...o, status: hit || o.status }}
      hit={!!hit}
      gone={gone}
      stamp={hit ? t(...STATUS[hit]) : o.status === 'new' ? undefined : t(...STATUS[o.status])}
    >
      {!hit && (
        <>
          {o.status === 'new' &&
            (no ? (
              <div className="form">
                <label>
                  {t('السبب، يوصل للزبون (اختياري)', 'Reason, sent to the customer (optional)')}
                  <input value={note} onChange={e => setNote(e.target.value)} autoFocus />
                </label>
                <div className="row">
                  <button onClick={() => setNo(false)}>{t('رجوع', 'Back')}</button>
                  <Btn
                    className="danger"
                    onClick={() =>
                      move('rejected', t('انرفض الطلب وانخبر الزبون', 'Rejected, and the customer was told'))
                    }
                  >
                    {t('رفض الطلب', 'Reject order')}
                  </Btn>
                </div>
              </div>
            ) : (
              <div className="row">
                <Btn
                  className="primary"
                  onClick={() =>
                    move('accepted', t('انقبل الطلب وانخبر الزبون', 'Accepted, and the customer was told'))
                  }
                >
                  {t('قبول', 'Accept')}
                </Btn>
                <button onClick={() => setNo(true)}>{t('رفض', 'Reject')}</button>
              </div>
            ))}
          {o.status === 'accepted' && (
            <div className="row">
              <Btn
                className="primary"
                onClick={() => move('shipped', t('صار بالتوصيل', 'Marked as shipped'))}
              >
                {t('طلع للتوصيل', 'Mark shipped')}
              </Btn>
            </div>
          )}
          {o.status === 'shipped' && (
            <div className="row">
              <Btn
                className="primary"
                onClick={() => move('delivered', t('تسلّم الطلب', 'Marked as delivered'))}
              >
                {t('تسلّم', 'Delivered')}
              </Btn>
              <Btn onClick={() => move('returned', t('رجع الطلب والمخزون', 'Returned, and stock restored'))}>
                {t('رجع', 'Returned')}
              </Btn>
            </div>
          )}
          {(o.status === 'accepted' || o.status === 'shipped') && (
            <button
              onClick={() =>
                navigator.clipboard.writeText(copyText(o)).then(
                  () => toast(t('انسخ. ألصقه بالواتساب للمندوب.', 'Copied. Paste it to your courier.')),
                  () => toast(t('ما كدر ينسخ', 'Could not copy'), true),
                )
              }
            >
              <I d={ICON.copy} />
              {t('نسخ للمندوب', 'Copy for courier')}
            </button>
          )}
          {chat && o.conversation_id && (
            <Link to={'/app/inbox/' + o.conversation_id}>{t('افتح المحادثة', 'Open chat')}</Link>
          )}
        </>
      )}
    </Slip>
  );
}
