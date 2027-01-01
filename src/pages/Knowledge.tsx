/** What the AI knows: shop details, delivery fees, learned answers, comment replies. */
import { useState } from 'react';
import { GOVS, type Row } from '../../server/types';
import { api, useT, useAct, useData, useMe, Remove, Switch } from '../lib';
import { Head } from '../components/common';

export function Knowledge() {
  const { t } = useT(),
    { me, reload } = useMe(),
    act = useAct(),
    i = me.shop.info,
    qs = useData<Row[]>('/questions'),
    rules = useData<Row[]>('/rules'),
    [all, setAll] = useState('');
  const [fees, setFees] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(i.delivery ?? {}).map(([k, v]) => [k, String(v)])),
  );
  const fields: [string, string, string][] = [
    ['about', t('عن المتجر', 'About the shop'), 'ملابس وإكسسوارات، توصيل لكل العراق'],
    ['hours', t('أوقات الدوام', 'Opening hours'), 'يومياً 10 الصبح لـ 10 بالليل'],
    ['address', t('العنوان', 'Address'), 'بغداد، الكرادة'],
    ['contact', t('أرقام التواصل', 'Contact numbers'), '0770…'],
    ['payment', t('طرق الدفع', 'Payment'), 'نقداً عند الاستلام'],
    ['returns', t('الاستبدال والإرجاع', 'Exchange and returns'), 'استبدال خلال 3 أيام'],
    ['warranty', t('الضمان', 'Warranty'), ''],
    ['offers', t('العروض الحالية', 'Current offers'), 'توصيل مجاني فوق 100,000'],
  ];
  const owner = me.user.role === 'owner';
  return (
    <>
      <Head title={t('معلومات المتجر', 'Shop knowledge')} />
      <div className="stack" style={{ gap: 24 }}>
        <form
          className="card form"
          onSubmit={async e => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            if (
              await act(
                () => api('/shop', 'PATCH', { info: { instructions: f.instructions } }),
                t('انحفظ. الرد الجاي يلتزم بيها.', 'Saved. The next reply will follow this.'),
              )
            )
              reload();
          }}
        >
          <h2>{t('تعلم منها', 'Teach it')}</h2>
          <p className="hint">
            {t(
              'خانة اختيارية تكتب بيها طريقتك الخاصة بالرد وأي قواعد تحب بيّاع يلتزم بيها مع زبائنك.',
              'Optional custom rules for how Bayaa replies and talks to your customers.',
            )}
          </p>
          <textarea
            name="instructions"
            rows={5}
            defaultValue={i.instructions ?? ''}
            placeholder={t(
              'درّب بيّاع بأمثلة واضحة (تگدر تفصل بين كل رسالة ورسالة بسطر فيه --- حتى تنرسل فقاعات منفصلة مثل إنستغرام):\nمرحبا .. معكم رهف ♥️\n---\nتم منحك خصم 23% صار سعره 30,000 بدل 39,000\n---\nإذا سأل الزبون «بكم؟» جاوبه بالسعر وبس بدون كليشة طويلة.',
              'Train Bayaa with clear examples (put --- on its own line to send separate chat bubbles):\nHi, this is Rahaf!\n---\nSpecial offer: 30,000 instead of 39,000\n---\nWhen asked "how much?", reply with the price only.',
            )}
            aria-label={t('تعلم منها', 'Teach it')}
          />
          <button className="primary" style={{ justifySelf: 'start' }} disabled={!owner}>
            {t('حفظ التوجيهات', 'Save instructions')}
          </button>
        </form>
        <form
          className="card form"
          onSubmit={async e => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            if (
              await act(
                () => api('/shop', 'PATCH', { info: { ...f, delivery: fees } }),
                t('انحفظ. الرد الجاي يعتمد عليه.', 'Saved. The next reply will use it.'),
              )
            )
              reload();
          }}
        >
          <h2>{t('شنو يعرف عن متجرك', 'What it knows about your shop')}</h2>
          <p className="hint">
            {t(
              'أي خانة تتركها فارغة، يسألك عنها بدل ما يخمّن.',
              'Leave one blank and it will ask you instead of guessing.',
            )}
          </p>
          <div
            className="cols"
            style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,320px),1fr))' }}
          >
            {fields.map(([k, l, p]) => (
              <label key={k}>
                {l}
                <textarea name={k} defaultValue={i[k] ?? ''} placeholder={p} />
              </label>
            ))}
          </div>
          <h2>{t('أجور التوصيل', 'Delivery fees')}</h2>
          <div className="row">
            <label style={{ flex: '0 1 210px' }}>
              {t('نفس السعر للفارغة', 'One fee for the blank ones')}
              <input type="number" min={0} value={all} onChange={e => setAll(e.target.value)} />
            </label>
            <button
              type="button"
              style={{ alignSelf: 'end' }}
              disabled={!all}
              onClick={() => setFees(f => Object.fromEntries(GOVS.map(([g]) => [g, f[g] || all])))}
            >
              {t('عبّي الباقي', 'Fill in')}
            </button>
          </div>
          <div className="fees">
            {GOVS.map(([g, en]) => (
              <label key={g}>
                {t(g, en)}
                <input
                  type="number"
                  min={0}
                  value={fees[g] ?? ''}
                  onChange={e => setFees({ ...fees, [g]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <label>
            {t('مدة التوصيل', 'Delivery time')}
            <input
              name="delivery_days"
              defaultValue={i.delivery_days ?? ''}
              placeholder="بغداد يومين، المحافظات 3 أيام"
            />
          </label>
          <button className="primary" style={{ justifySelf: 'start' }} disabled={!owner}>
            {t('حفظ المعلومات', 'Save')}
          </button>
        </form>
        <div className="two" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,360px),1fr))' }}>
          <section className="card stack">
            <h2>{t('أجوبة تعلمها منك', 'Answers it learned from you')}</h2>
            {qs.data
              ?.filter(q => q.answer)
              .map(q => (
                <div key={q.id} className="row between">
                  <div className="grow">
                    <strong>{q.question}</strong>
                    <p>{q.answer}</p>
                  </div>
                  <Remove
                    what={q.question}
                    label={t('حذف', 'Delete')}
                    action={async () => {
                      await act(() => api('/questions/' + q.id, 'DELETE'));
                      void qs.load();
                    }}
                  />
                </div>
              ))}
            <form
              className="form"
              onSubmit={async e => {
                e.preventDefault();
                const el = e.currentTarget;
                if (
                  await act(
                    () => api('/questions', 'POST', Object.fromEntries(new FormData(el))),
                    t('انحفظ', 'Saved'),
                  )
                ) {
                  el.reset();
                  void qs.load();
                }
              }}
            >
              <label>
                {t('سؤال يتكرر', 'A common question')}
                <input name="question" required />
              </label>
              <label>
                {t('جوابه', 'Its answer')}
                <textarea name="answer" required />
              </label>
              <button>{t('إضافة جواب', 'Add answer')}</button>
            </form>
          </section>
          <section className="card stack">
            <h2>{t('الرد على التعليقات بالخاص', 'Private replies to comments')}</h2>
            <p className="hint">
              {t(
                'إذا التعليق بيه وحدة من هاي الكلمات، ترسل له رسالة على الخاص. رسالة وحدة لكل تعليق.',
                'When a comment contains one of these words, the person gets one direct message.',
              )}
            </p>
            {rules.data?.map(r => (
              <div key={r.id} className="stack" style={{ gap: 4 }}>
                <div className="row between">
                  <strong className="grow">{r.keyword}</strong>
                  <Switch
                    on={r.active}
                    label={t(`${r.hits} رد`, `${r.hits} sent`)}
                    set={async v => {
                      await act(() => api('/rules/' + r.id, 'PATCH', { active: v }));
                      void rules.load();
                    }}
                  />
                  <Remove
                    what={r.keyword}
                    label={t('حذف', 'Delete')}
                    action={async () => {
                      await act(() => api('/rules/' + r.id, 'DELETE'));
                      void rules.load();
                    }}
                  />
                </div>
                <p>{r.reply}</p>
              </div>
            ))}
            <form
              className="form"
              onSubmit={async e => {
                e.preventDefault();
                const el = e.currentTarget;
                if (
                  await act(
                    () => api('/rules', 'POST', Object.fromEntries(new FormData(el))),
                    t('انحفظ', 'Saved'),
                  )
                ) {
                  el.reset();
                  void rules.load();
                }
              }}
            >
              <label>
                {t('الكلمات، افصل بفاصلة', 'Words, separated by commas')}
                <input name="keyword" placeholder="السعر، شكد" required />
              </label>
              <label>
                {t('الرسالة', 'Message')}
                <textarea name="reply" required maxLength={480} />
              </label>
              <button>{t('إضافة رد', 'Add reply')}</button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
