/** Instagram, voice, team, notifications, plan and account. */
import { useEffect, useState } from 'react';
import { PLANS, type Plan, type Row } from '../../server/types';
import {
  api,
  query,
  go,
  Link,
  type Theme,
  getTheme,
  setTheme,
  useT,
  LangSwitch,
  useToast,
  useAct,
  useData,
  num,
  useMe,
  Btn,
  Remove,
  Switch,
} from '../lib';
import { usageText, who, Head } from '../components/common';

export function Settings() {
  const { t } = useT(),
    { me, reload } = useMe(),
    act = useAct(),
    team = useData<Row[]>('/team'),
    [url, setUrl] = useState(''),
    owner = me.user.role === 'owner',
    s = me.shop;
  const res = query().get('ig');
  const R: Record<string, [string, string]> = {
    ok: ['تم الربط. من هسه يرد على زبائنك.', 'Connected. It now answers your customers.'],
    denied: ['ما اكتمل الربط لأن الموافقة انلغت.', 'Not connected, because permission was declined.'],
    expired: ['انتهى وقت الربط. جرّب مرة ثانية.', 'That took too long. Try again.'],
    taken: ['هذا الحساب مربوط بمتجر ثاني.', 'That account is connected to another shop.'],
    failed: [
      'إنستغرام رفض الربط. تأكد الحساب احترافي وجرّب.',
      'Instagram refused. Check the account is professional and try again.',
    ],
    not_configured: ['مفاتيح Meta بعد ما انضافت لهذا الموقع.', 'This site has no Meta keys yet.'],
  };
  const save = async (p: Row) => {
    if (await act(() => api('/shop', 'PATCH', p), t('انحفظ', 'Saved'))) reload();
  };
  return (
    <>
      <Head title={t('الإعدادات', 'Settings')}>
        {me.admin && (
          <Link to="/app/admin" className="btn">
            {t('الإدارة', 'Admin')}
          </Link>
        )}
        <Look />
        <LangSwitch />
      </Head>
      <div className="two" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,380px),1fr))' }}>
        <section className="card stack">
          <h2>{t('حساب إنستغرام', 'Instagram account')}</h2>
          {res && R[res] && <p className={'tag ' + (res === 'ok' ? 'green' : 'red')}>{t(...R[res])}</p>}
          {me.channel ? (
            <>
              <p>
                <strong dir="ltr">@{me.channel.username}</strong>{' '}
                <span className={'tag ' + (me.channel.status === 'ok' ? 'green' : 'red')}>
                  {me.channel.status === 'ok'
                    ? t('مربوط', 'Connected')
                    : t('يحتاج ربط من جديد', 'Reconnect needed')}
                </span>
              </p>
              <div className="row">
                {me.channel.status !== 'ok' && (
                  <a className="btn primary" href="/api/instagram/connect">
                    {t('اربط من جديد', 'Reconnect')}
                  </a>
                )}
                <Remove
                  className="danger"
                  disabled={!owner}
                  what={'@' + me.channel.username}
                  label={t('فصل الحساب', 'Disconnect')}
                  body={t(
                    'يتوقف الرد على رسائل إنستغرام. تكدر تربطه مرة ثانية.',
                    'Replies to Instagram messages stop. You can connect it again.',
                  )}
                  action={async () => {
                    await act(() => api('/instagram', 'DELETE'), t('انفصل الحساب', 'Disconnected'));
                    reload();
                  }}
                />
              </div>
            </>
          ) : (
            <>
              <ol className="setup">
                <li>
                  {t(
                    'خلي حسابك احترافي من إعدادات إنستغرام',
                    'Switch to a professional account in Instagram',
                  )}
                </li>
                <li>{t('اضغط الربط ووافق على كل الصلاحيات', 'Press connect and allow every permission')}</li>
                <li>
                  {t(
                    'بإنستغرام، اسمح بالوصول للرسائل للأدوات المربوطة',
                    'In Instagram, allow connected tools to access messages',
                  )}
                </li>
              </ol>
              {me.can_connect ? (
                <a className="btn primary" href="/api/instagram/connect">
                  {t('اربط إنستغرام', 'Connect Instagram')}
                </a>
              ) : (
                <p className="hint">
                  {me.demo
                    ? t(
                        'الربط الحقيقي يشتغل بعد النشر وإضافة مفاتيح Meta.',
                        'Real connection works once deployed with Meta keys.',
                      )
                    : t(...R.not_configured)}
                </p>
              )}
            </>
          )}
        </section>
        <section className="card stack">
          <h2>{t('حساب واتساب (لكل متجر)', 'WhatsApp Business')}</h2>
          {me.wa_channel ? (
            <>
              <p>
                <strong dir="ltr">{me.wa_channel.display_phone}</strong>{' '}
                <span className="tag green">{t('مربوط', 'Connected')}</span>
              </p>
              <div className="row">
                <Remove
                  className="danger"
                  disabled={!owner}
                  what={me.wa_channel.display_phone}
                  label={t('فصل واتساب', 'Disconnect')}
                  body={t(
                    'يتوقف الرد الآلي على رسائل واتساب لهذا المتجر. تكدر تربطه مرة ثانية.',
                    'WhatsApp auto-replies stop for this shop. You can reconnect it anytime.',
                  )}
                  action={async () => {
                    await act(() => api('/whatsapp', 'DELETE'), t('انفصل واتساب', 'Disconnected'));
                    reload();
                  }}
                />
              </div>
            </>
          ) : (
            <form
              className="stack"
              style={{ gap: 10 }}
              onSubmit={async e => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                if (
                  await act(
                    () =>
                      api('/whatsapp/connect', 'POST', {
                        display_phone: fd.get('display_phone'),
                        phone_id: fd.get('phone_id'),
                        token: fd.get('token'),
                      }),
                    t('تم ربط واتساب', 'WhatsApp connected'),
                  )
                )
                  reload();
              }}
            >
              <label>
                {t('رقم واتساب المتجر', 'Shop WhatsApp number')}
                <input name="display_phone" dir="ltr" placeholder="+964 770 123 4567" required />
              </label>
              <label>
                {t('Phone Number ID (من Meta)', 'Phone Number ID (from Meta)')}
                <input name="phone_id" dir="ltr" placeholder="123456789012345" required />
              </label>
              <label>
                {t('Access Token (من Meta)', 'Access Token (from Meta)')}
                <input name="token" type="password" dir="ltr" placeholder="EAA..." required />
              </label>
              <button className="primary" style={{ alignSelf: 'start' }} disabled={!owner}>
                {t('ربط واتساب', 'Connect WhatsApp')}
              </button>
              <p className="hint">
                {t(
                  'كل متجر يربط رقمه الخاص حتى يرد بيّاع على زبائن واتساب من نفس أسعار المتجر.',
                  'Each shop connects its own WhatsApp number so Bayaa answers its customers from its own prices.',
                )}
              </p>
            </form>
          )}
        </section>
        <section className="card stack">
          <h2>{t('فيسبوك وماسنجر', 'Facebook & Messenger')}</h2>
          {me.fb_channel ? (
            <>
              <p>
                <strong>{me.fb_channel.page_name}</strong>{' '}
                <span className="tag green">{t('مربوط', 'Connected')}</span>
              </p>
              <div className="row">
                <Remove
                  className="danger"
                  disabled={!owner}
                  what={me.fb_channel.page_name}
                  label={t('فصل الصفحة', 'Disconnect')}
                  body={t(
                    'يتوقف الرد الآلي على رسائل ماسنجر وتعليقات فيسبوك لهذا المتجر.',
                    'Messenger and Facebook comment auto-replies stop for this shop.',
                  )}
                  action={async () => {
                    await act(() => api('/facebook', 'DELETE'), t('انفصلت الصفحة', 'Disconnected'));
                    reload();
                  }}
                />
              </div>
            </>
          ) : (
            <form
              className="stack"
              style={{ gap: 10 }}
              onSubmit={async e => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                if (
                  await act(
                    () =>
                      api('/facebook/connect', 'POST', {
                        page_name: fd.get('page_name'),
                        page_id: fd.get('page_id'),
                        token: fd.get('token'),
                      }),
                    t('تم ربط صفحة فيسبوك', 'Facebook page connected'),
                  )
                )
                  reload();
              }}
            >
              <label>
                {t('اسم صفحة فيسبوك', 'Facebook Page name')}
                <input name="page_name" placeholder={t('مثلاً: عيادة نوفا', 'e.g. Nova Clinic')} required />
              </label>
              <label>
                {t('Page ID (من Meta)', 'Page ID (from Meta)')}
                <input name="page_id" dir="ltr" placeholder="123456789012345" required />
              </label>
              <label>
                {t('Page Access Token (من Meta)', 'Page Access Token (from Meta)')}
                <input name="token" type="password" dir="ltr" placeholder="EAA..." required />
              </label>
              <button className="primary" style={{ alignSelf: 'start' }} disabled={!owner}>
                {t('ربط فيسبوك وماسنجر', 'Connect Facebook & Messenger')}
              </button>
              <p className="hint">
                {t(
                  'بعد تفعيل Messenger و Pages في تطبيق Meta، الصق بيانات الصفحة هنا حتى يرد بيّاع على ماسنجر وتعليقات فيسبوك.',
                  'After enabling Messenger & Pages in your Meta app, paste your page details here.',
                )}
              </p>
            </form>
          )}
        </section>
        <section className="card stack">
          <h2>{t('طريقة الرد', 'How it replies')}</h2>
          <label>
            {t('اللهجة', 'Voice')}
            <select value={s.tone} disabled={!owner} onChange={e => save({ tone: e.target.value })}>
              <option value="iraqi">{t('عراقية ودودة', 'Friendly Iraqi')}</option>
              <option value="formal">{t('فصحى مهذبة', 'Polite formal Arabic')}</option>
            </select>
          </label>
          <Switch
            on={s.auto_followup}
            label={t('يرسل التذكير بدون موافقتي', 'Send follow-ups without asking me')}
            set={v => save({ auto_followup: v })}
          />
          <p className="hint">
            {t(
              'تذكير واحد فقط، وخلال 24 ساعة من آخر رسالة.',
              'One reminder only, within 24 hours of their last message.',
            )}
          </p>
          <form
            className="stack"
            style={{ gap: 10 }}
            onSubmit={e => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              void save({ name: fd.get('name'), owner_phone: fd.get('owner_phone') });
            }}
          >
            <label>
              {t('اسم المتجر', 'Shop name')}
              <input name="name" defaultValue={s.name} />
            </label>
            <label>
              {t('أرقام واتساب لإشعارات الطلبات والفريق', 'WhatsApp numbers for order & team alerts')}
              <input
                name="owner_phone"
                dir="ltr"
                placeholder="07701234567, 07801234567"
                defaultValue={s.owner_phone ?? ''}
              />
              <small>
                {t(
                  'تگدر تضيف لحد 5 أرقام (رقمك وأرقام الموظفين)، افصل بينهم بفاصلة.',
                  'Add up to 5 numbers (yours and staff), separated by commas.',
                )}
              </small>
            </label>
            <button style={{ alignSelf: 'start' }} disabled={!owner}>
              {t('حفظ', 'Save')}
            </button>
          </form>
        </section>
        <section className="card stack">
          <h2>{t('الفريق', 'Team')}</h2>
          {team.data?.map(m => (
            <div key={m.id} className="row between">
              <div className="grow">
                <strong>{m.name}</strong>{' '}
                <span className="mute">{m.role === 'owner' ? t('المالك', 'Owner') : t('موظف', 'Staff')}</span>
                <div className="mute" dir="ltr" style={{ textAlign: 'start' }}>
                  {m.email}
                </div>
              </div>
              {owner && m.role !== 'owner' && (
                <Remove
                  what={m.name}
                  label={t('إزالة', 'Remove')}
                  body={t('راح ينقطع دخوله للمتجر فوراً.', 'They lose access to the shop at once.')}
                  action={async () => {
                    await act(() => api('/team/' + m.id, 'DELETE'));
                    void team.load();
                  }}
                />
              )}
            </div>
          ))}
          <p className="hint">
            {t(
              'الموظف يرد ويدير الطلبات والمنتجات، وما يغيّر إعدادات المتجر.',
              'Staff can reply and manage orders and products, but not change shop settings.',
            )}
          </p>
          {url ? (
            <label>
              {t(
                'أرسل هذا الرابط للموظف. صالح 3 أيام ولمرة وحدة.',
                'Send this link. It works once, for 3 days.',
              )}
              <input readOnly value={url} dir="ltr" onFocus={e => e.target.select()} />
            </label>
          ) : (
            <button
              disabled={!owner}
              onClick={() => act(async () => setUrl((await api('/team/invite', 'POST')).url))}
            >
              {t('رابط دعوة موظف', 'Create an invite link')}
            </button>
          )}
        </section>
        <Alerts />
        <section className="card stack">
          <h2>{t('الباقة', 'Plan')}</h2>
          <p>
            <strong>{t(...(PLANS[s.plan as Plan].name as unknown as [string, string]))}</strong>:{' '}
            {usageText(me.usage, t)}
            {me.usage.ends_at && !me.usage.over && (
              <span className="mute">
                {' '}
                {t('لغاية', 'until')} {new Date(me.usage.ends_at).toLocaleDateString('en-GB')}
              </span>
            )}
          </p>
          <div className="pick">
            {(['starter', 'growth', 'pro'] as const).map(k => (
              <button
                key={k}
                disabled={!owner}
                aria-pressed={me.wanted_plan === k}
                onClick={async () => {
                  if (
                    await act(() => api('/plan', 'POST', { plan: k }), t('وصلنا طلبك', 'We got your request'))
                  )
                    reload();
                }}
              >
                <span>{t(PLANS[k].name[0], PLANS[k].name[1])}</span>
                <b dir="ltr">${PLANS[k].usd}</b>
                <small className="mute">
                  {t(
                    `${num(PLANS[k].customers)} زبون بالشهر`,
                    `${num(PLANS[k].customers)} customers a month`,
                  )}
                </small>
              </button>
            ))}
          </div>
          <p className="hint">
            {me.wanted_plan
              ? t(
                  'وصلنا طلبك. نتواصل وياك للدفع، وتتفعل الباقة بعده مباشرة.',
                  'We got your request. We’ll contact you about payment, and the plan starts right after.',
                )
              : t(
                  'اختار باقة ونتواصل وياك للدفع. عند الحد يوقف عن الزبائن الجدد، بدون مبلغ إضافي.',
                  'Choose one and we’ll contact you about payment. At the limit it stops for new customers, with no extra charge.',
                )}
          </p>
          {me.contact && (
            <a className="btn" href={'https://wa.me/' + me.contact.replace(/\D/g, '')}>
              {t('راسلنا على واتساب', 'Message us on WhatsApp')}
            </a>
          )}
        </section>
        {!me.demo && (
          <section className="card stack">
            <h2>{t('حسابك', 'Your account')}</h2>
            <form
              className="form"
              onSubmit={async e => {
                e.preventDefault();
                const el = e.currentTarget;
                if (
                  await act(
                    () => api('/auth/password', 'POST', Object.fromEntries(new FormData(el))),
                    t('تغيّرت كلمة المرور', 'Password changed'),
                  )
                )
                  el.reset();
              }}
            >
              <label>
                {t('كلمة المرور الحالية', 'Current password')}
                <input name="current" type="password" required autoComplete="current-password" dir="ltr" />
              </label>
              <label>
                {t('كلمة المرور الجديدة', 'New password')}
                <input
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  dir="ltr"
                />
              </label>
              <div className="row">
                <button>{t('تغيير كلمة المرور', 'Change password')}</button>
                <Btn
                  className="quiet"
                  onClick={async () => {
                    await act(() => api('/auth/logout', 'POST'));
                    go('/');
                  }}
                >
                  {t('تسجيل الخروج', 'Sign out')}
                </Btn>
              </div>
            </form>
          </section>
        )}
      </div>
    </>
  );
}

function Look() {
  const { t } = useT(),
    [v, set] = useState<Theme>(getTheme);
  return (
    <label className="row" style={{ display: 'flex', flexWrap: 'nowrap' }}>
      {t('المظهر', 'Theme')}
      <select
        value={v}
        style={{ width: 'auto' }}
        onChange={e => {
          const x = e.target.value as Theme;
          set(x);
          setTheme(x);
        }}
      >
        <option value="system">{t('مثل الجهاز', 'Match device')}</option>
        <option value="light">{t('فاتح', 'Light')}</option>
        <option value="dark">{t('داكن', 'Dark')}</option>
      </select>
    </label>
  );
}

/** ---------- Phone notifications ---------- */
function Alerts() {
  const { t } = useT(),
    { me } = useMe(),
    act = useAct(),
    toast = useToast(),
    [on, setOn] = useState<boolean | null>(null);
  const can =
      !!me.push_key && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    apple = /iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches;
  useEffect(() => {
    if (can)
      navigator.serviceWorker
        .getRegistration('/sw.js')
        .then(r => r?.pushManager.getSubscription())
        .then(
          s => setOn(!!s),
          () => setOn(false),
        );
  }, [can]);
  const enable = () =>
    act(async () => {
      if ((await Notification.requestPermission()) !== 'granted')
        return toast(
          t(
            'المتصفح مانع الإشعارات. اسمح بيها من إعداداته.',
            'Your browser is blocking notifications. Allow them in its settings.',
          ),
          true,
        );
      await navigator.serviceWorker.register('/sw.js');
      const r = await navigator.serviceWorker.ready;
      const k = me.push_key.replace(/-/g, '+').replace(/_/g, '/'),
        sub = await r.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: Uint8Array.from(atob(k + '='.repeat((4 - (k.length % 4)) % 4)), c =>
            c.charCodeAt(0),
          ),
        });
      await api('/push', 'POST', { sub: sub.toJSON() });
      setOn(true);
    });
  const disable = () =>
    act(async () => {
      const s = await (
        await navigator.serviceWorker.getRegistration('/sw.js')
      )?.pushManager.getSubscription();
      if (s) {
        await api('/push/remove', 'POST', { endpoint: s.endpoint });
        await s.unsubscribe();
      }
      setOn(false);
    });
  return (
    <section className="card stack">
      <h2>{t('إشعارات الموبايل', 'Phone notifications')}</h2>
      <p>
        {t(
          'يوصلك إشعار لكل طلب جديد، ولكل زبون يحتاجك.',
          'Get notified about every new order and every customer who needs you.',
        )}
      </p>
      {me.demo ? (
        <p className="hint">{t('تشتغل بعد نشر الموقع.', 'Works once the site is online.')}</p>
      ) : !me.push_key ? (
        <p className="hint">
          {t('الإشعارات بعد ما تفعّلت بهذا الموقع.', 'Notifications are not set up on this site yet.')}
        </p>
      ) : apple ? (
        <p className="hint">
          {t(
            'على الآيفون: اضغط زر المشاركة، بعدين «إضافة إلى الشاشة الرئيسية»، وافتح بيّاع من هناك.',
            'On iPhone: tap Share, then “Add to Home Screen”, and open the app from there.',
          )}
        </p>
      ) : !can ? (
        <p className="hint">
          {t('هذا المتصفح ما يدعم الإشعارات.', 'This browser doesn’t support notifications.')}
        </p>
      ) : on ? (
        <div className="row">
          <span className="tag green">{t('شغالة على هذا الجهاز', 'On for this device')}</span>
          <Btn className="quiet" onClick={disable}>
            {t('إيقاف', 'Turn off')}
          </Btn>
        </div>
      ) : (
        <Btn className="primary" onClick={enable}>
          {t('شغّل الإشعارات على هذا الجهاز', 'Turn on for this device')}
        </Btn>
      )}
    </section>
  );
}
