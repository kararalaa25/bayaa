/** Products, one at a time or pasted as a list. */
import { useState } from 'react';
import { type Row } from '../../server/types';
import { api, here, useT, useAct, useData, num, Money, useMe, Loading, Empty, Remove, Dialog } from '../lib';
import { Head } from '../components/common';
import { parseRows } from '../parse';

async function shrinkImage(file: File): Promise<{ mime: string; data: string }> {
  const dataUrl = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result ?? ''));
    r.onerror = () => rej(new Error('read failed'));
    r.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('image decode failed'));
    i.src = dataUrl;
  });
  const max = 1200;
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * scale));
  c.height = Math.max(1, Math.round(img.height * scale));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const out = c.toDataURL('image/jpeg', 0.82);
  return { mime: 'image/jpeg', data: out.split(',')[1] ?? '' };
}

export function Products() {
  const { t } = useT(),
    { reload } = useMe(),
    act = useAct(),
    d = useData<Row[]>('/products'),
    [edit, setEdit] = useState<Row | null>(null),
    [imgs, setImgs] = useState<string[]>([]),
    [up, setUp] = useState(false),
    [saving, setSaving] = useState(false),
    [formErr, setFormErr] = useState(''),
    [paste, setPaste] = useState(false),
    [q, setQ] = useState('');
  const openEdit = (p: Row) => {
    setEdit(p);
    setImgs(Array.isArray(p.images) ? p.images : []);
    setFormErr('');
  };
  const after = () => {
    setEdit(null);
    setImgs([]);
    setFormErr('');
    setPaste(false);
    void d.load();
    reload();
  };
  const uploadFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUp(true);
    setFormErr('');
    try {
      const room = Math.max(0, 8 - imgs.length);
      const added: string[] = [];
      for (const f of Array.from(files).slice(0, room)) {
        const { mime, data } = await shrinkImage(f);
        const r = await api('/media', 'POST', { mime, data });
        if (r?.url) added.push(r.url);
      }
      if (added.length) setImgs(x => [...x, ...added].slice(0, 8));
    } catch {
      setFormErr(t('تعذر رفع الصورة، حاول مرة ثانية.', 'Could not upload photo, please try again.'));
    } finally {
      setUp(false);
    }
  };
  if (!d.data) return <Loading error={d.error} />;
  const rows = d.data.filter(p => !q || p.name.includes(q));
  return (
    <>
      <Head title={t('المنتجات', 'Products')}>
        <button onClick={() => setPaste(true)}>{t('ألصق قائمة', 'Paste a list')}</button>
        <button className="primary" onClick={() => openEdit({})}>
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
                    {p.images?.length > 0 && (
                      <span className="tag"> {t(`${p.images.length} صور`, `${p.images.length} photos`)}</span>
                    )}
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
                    <button className="quiet" onClick={() => openEdit(p)}>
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
              if (saving || up) return;
              setSaving(true);
              setFormErr('');
              const b: Row = Object.fromEntries(new FormData(e.currentTarget));
              b.active = b.active === 'on';
              b.images = imgs;
              try {
                const ok = await act(
                  () => api('/products' + (edit.id ? '/' + edit.id : ''), edit.id ? 'PUT' : 'POST', b),
                  t('انحفظ', 'Saved'),
                );
                if (ok) after();
                else
                  setFormErr(
                    t(
                      'ما انحفظ المنتج، تأكد من الاسم والسعر وحاول مرة ثانية.',
                      'Could not save product. Check name and price and try again.',
                    ),
                  );
              } finally {
                setSaving(false);
              }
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
            <div className="stack" style={{ gap: 8 }}>
              <label>
                {t('صور المنتج والمكونات', 'Product & ingredients photos')}
                <small>
                  {t(
                    'تنرسل تلقائياً للزبون إذا سأل عن الصور أو المكونات (لحد 8 صور).',
                    'Sent automatically when a customer asks for photos or ingredients (up to 8).',
                  )}
                </small>
              </label>
              {imgs.length > 0 && (
                <div className="thumbs">
                  {imgs.map((u, i) => (
                    <span key={u + i} className="thumb">
                      <img src={u} alt="" />
                      <button
                        type="button"
                        aria-label={t('حذف الصورة', 'Remove photo')}
                        onClick={() => setImgs(x => x.filter((_, j) => j !== i))}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {imgs.length < 8 && (
                <label className={'btn' + (up ? ' busy' : '')} style={{ width: 'fit-content' }}>
                  {up ? t('جاري الرفع…', 'Uploading…') : t('إضافة صور', 'Add photos')}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={up}
                    style={{ display: 'none' }}
                    onChange={e => {
                      void uploadFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>
            <label className="row" style={{ display: 'flex' }}>
              <input type="checkbox" name="active" defaultChecked={edit.active !== false} />
              {t('معروض للبيع', 'On sale')}
            </label>
            {formErr && (
              <p className="danger" role="alert">
                {formErr}
              </p>
            )}
            <div className="row">
              <button className={'primary' + (saving ? ' busy' : '')} disabled={saving || up}>
                {saving ? t('جاري الحفظ…', 'Saving…') : t('حفظ', 'Save')}
              </button>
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
