/** Products, one at a time or pasted as a list. */
import { useState } from 'react';
import { type Row } from '../../server/types';
import { api, here, useT, useAct, useData, num, Money, useMe, Loading, Empty, Remove, Dialog } from '../lib';
import { Head } from '../components/common';
import { parseRows } from '../parse';

export function Products() {
  const { t } = useT(),
    { reload } = useMe(),
    act = useAct(),
    d = useData<Row[]>('/products'),
    [edit, setEdit] = useState<Row | null>(null),
    [paste, setPaste] = useState(false),
    [q, setQ] = useState('');
  const after = () => {
    setEdit(null);
    setPaste(false);
    void d.load();
    reload();
  };
  if (!d.data) return <Loading error={d.error} />;
  const rows = d.data.filter(p => !q || p.name.includes(q));
  return (
    <>
      <Head title={t('المنتجات', 'Products')}>
        <button onClick={() => setPaste(true)}>{t('ألصق قائمة', 'Paste a list')}</button>
        <button className="primary" onClick={() => setEdit({})}>
          {t('منتج جديد', 'New product')}
        </button>
      </Head>
      {!d.data.length ? (
        <div className="card">
          <Empty title={t('بعد ما أضفت منتجات', 'No products yet')}>
            <p>
              {t(
                'ما يذكر أي منتج أو سعر مو موجود هنا.',
                'It never mentions a product or price that isn’t here.',
              )}
            </p>
            <button className="primary" onClick={() => setPaste(true)}>
              {t('ألصق قائمتك من إكسل', 'Paste your list from Excel')}
            </button>
          </Empty>
        </div>
      ) : (
        <div className="card">
          {d.data.length > 8 && (
            <input
              type="search"
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder={t('بحث', 'Search')}
              aria-label={t('بحث', 'Search')}
            />
          )}
          <table className="products">
            <thead>
              <tr>
                <th>{t('المنتج', 'Product')}</th>
                <th>{t('السعر', 'Price')}</th>
                <th>{t('المخزون', 'Stock')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(p => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.name}</strong>
                    {!p.active && <span className="tag"> {t('مخفي', 'Hidden')}</span>}
                    <div className="mute">{p.variants.join('، ')}</div>
                  </td>
                  <td>
                    <Money n={p.price} />
                  </td>
                  <td data-l={t('المخزون:', 'Stock:')}>
                    {p.stock === null ? (
                      t('ما ينحسب', 'Not tracked')
                    ) : p.stock === 0 ? (
                      <span className="tag red">{t('خلصان', 'Sold out')}</span>
                    ) : p.stock <= 3 ? (
                      <span className="tag red">{t(`باقي ${p.stock}`, `${p.stock} left`)}</span>
                    ) : (
                      num(p.stock)
                    )}
                  </td>
                  <td>
                    <button className="quiet" onClick={() => setEdit(p)}>
                      {t('تعديل', 'Edit')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && (
        <Dialog
          title={edit.id ? t('تعديل المنتج', 'Edit product') : t('منتج جديد', 'New product')}
          onClose={() => setEdit(null)}
        >
          <form
            className="form"
            onSubmit={async e => {
              e.preventDefault();
              const b: Row = Object.fromEntries(new FormData(e.currentTarget));
              b.active = b.active === 'on';
              if (
                await act(
                  () => api('/products' + (edit.id ? '/' + edit.id : ''), edit.id ? 'PUT' : 'POST', b),
                  t('انحفظ', 'Saved'),
                )
              )
                after();
            }}
          >
            <label>
              {t('الاسم', 'Name')}
              <input name="name" defaultValue={edit.name} required />
            </label>
            <div className="cols">
              <label>
                {t('السعر بالدينار', 'Price in dinars')}
                <input
                  name="price"
                  inputMode="numeric"
                  type="number"
                  min={1}
                  defaultValue={edit.price}
                  required
                />
              </label>
              <label>
                {t('قبل الخصم (اختياري)', 'Before discount (optional)')}
                <input name="compare_at" type="number" min={0} defaultValue={edit.compare_at ?? ''} />
              </label>
              <label>
                {t('المخزون', 'Stock')}
                <input name="stock" type="number" min={0} defaultValue={edit.stock ?? ''} />
                <small>{t('فارغ = ما ينحسب', 'Blank = not tracked')}</small>
              </label>
            </div>
            <label>
              {t('الألوان أو القياسات', 'Colours or sizes')}
              <input name="variants" defaultValue={edit.variants?.join('، ')} placeholder="S، M، L" />
            </label>
            <label>
              {t('أسماء ثانية يكتبها الزبائن', 'Other names customers use')}
              <input name="aliases" defaultValue={edit.aliases?.join('، ')} />
            </label>
            <label>
              {t('الوصف', 'Description')}
              <textarea name="descr" defaultValue={edit.descr} />
            </label>
            <label className="row" style={{ display: 'flex' }}>
              <input type="checkbox" name="active" defaultChecked={edit.active !== false} />
              {t('معروض للبيع', 'On sale')}
            </label>
            <div className="row">
              <button className="primary">{t('حفظ', 'Save')}</button>
              {edit.id && (
                <Remove
                  className="danger"
                  what={edit.name}
                  label={t('حذف المنتج', 'Delete product')}
                  action={async () => {
                    if (await act(() => api('/products/' + edit.id, 'DELETE'), t('انحذف', 'Deleted')))
                      after();
                  }}
                />
              )}
            </div>
          </form>
        </Dialog>
      )}
      {paste && <Paste done={after} close={() => setPaste(false)} />}
    </>
  );
}

export function Paste({ done, close }: { done: () => void; close: () => void }) {
  const { t } = useT(),
    act = useAct(),
    [s, set] = useState(''),
    rows = parseRows(s),
    good = rows.filter(r => r.name && r.price);
  return (
    <Dialog title={t('ألصق قائمة منتجات', 'Paste a product list')} onClose={close}>
      <div className="form">
        <label>
          {t('الاسم، السعر، المخزون، القياسات', 'Name, price, stock, sizes')}
          <small>
            {t(
              'انسخ الأعمدة من إكسل، أو اكتب كل منتج بسطر وافصل بـ |',
              'Copy columns from Excel, or write one product per line separated by |',
            )}
          </small>
          <textarea
            style={{ minHeight: 170 }}
            value={s}
            onChange={e => set(e.target.value)}
            placeholder={'جاكيت جينز | 85,000 | 7 | S، M، L\nساعة كلاسيك | 45 ألف | 12'}
          />
        </label>
        {rows.length > 0 && (
          <>
            <table>
              <tbody>
                {rows.slice(0, 5).map((r, i) => (
                  <tr key={i}>
                    <td>{r.name}</td>
                    <td>
                      {r.price ? (
                        <Money n={r.price} />
                      ) : (
                        <span className="tag red">{t('بدون سعر', 'No price')}</span>
                      )}
                    </td>
                    <td>{r.stock ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 5 && (
              <p className="mute">{t(`و${rows.length - 5} غيرها`, `and ${rows.length - 5} more`)}</p>
            )}
          </>
        )}
        <button
          className="primary"
          disabled={!good.length}
          onClick={async () => {
            if (
              await act(
                () => api('/products', 'POST', { rows: good }),
                t(`انضافت ${good.length} منتجات`, `Added ${good.length} products`),
              )
            )
              done();
          }}
        >
          {t(`إضافة ${good.length} منتج`, `Add ${good.length} products`)}
        </button>
      </div>
    </Dialog>
  );
}
