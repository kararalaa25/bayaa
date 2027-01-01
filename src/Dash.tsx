/** The dashboard frame: menu, AI switch, and which page to show. */
import { useEffect, useState } from 'react';
import { BRAND, type Row } from '../server/types';
import { api, go, usePath, Link, I, useT, LangSwitch, useAct, useData, Me, Loading, Switch } from './lib';
import { usageText } from './components/common';
import { Today } from './pages/Today';
import { Inbox } from './pages/Inbox';
import { TryIt } from './pages/TryIt';
import { Orders } from './pages/Orders';
import { Products } from './pages/Products';
import { Knowledge } from './pages/Knowledge';
import { Insights } from './pages/Insights';
import { Settings } from './pages/Settings';
import { Admin } from './pages/Admin';

const NAV: [string, string, string, string][] = [
  ['/app', 'اليوم', 'Today', 'M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z'],
  ['/app/inbox', 'الرسائل', 'Inbox', 'M4 5h16v11H9l-5 4z'],
  ['/app/orders', 'الطلبات', 'Orders', 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h4'],
  ['/app/products', 'المنتجات', 'Products', 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8'],
  ['/app/brain', 'معلوماتي', 'Knowledge', 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 8h6M9 12h6'],
  ['/app/insights', 'الأرقام', 'Insights', 'M5 20V11M12 20V4M19 20v-6'],
  ['/app/settings', 'الإعدادات', 'Settings', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4'],
];

export function Dash() {
  const path = usePath(),
    { t } = useT(),
    { data: me, error, load } = useData<Row>('/me', 20000),
    today = useData<Row>(me ? '/today' : null, 8000),
    act = useAct(),
    [hideBars, setHideBars] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 40) setHideBars(false);
      else if (y > last + 6) setHideBars(true);
      else if (y < last - 6) setHideBars(false);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    if (error === 'auth') go('/login');
  }, [error]);
  const waiting = today.data
    ? today.data.orders.length + today.data.needs.length + today.data.questions.length
    : 0;
  useEffect(() => {
    document.title = (waiting ? `(${waiting}) ` : '') + t(BRAND.ar, BRAND.en);
  }, [waiting, t]);
  if (!me) return <Loading error={error === 'auth' ? '' : error} />;
  const d = today.data,
    needs = waiting;
  const ai = (
    <Switch
      on={me.shop.ai_on}
      label={me.shop.ai_on ? t('الرد الآلي شغال', 'AI is on') : t('الرد الآلي متوقف', 'AI is off')}
      set={async v => {
        await act(() => api('/shop', 'PATCH', { ai_on: v }));
        void load();
      }}
    />
  );
  const page = path.replace(/^\/app\/?/, '').split('/');
  return (
    <Me.Provider
      value={{
        me,
        reload: () => {
          void load();
          void today.load();
        },
      }}
    >
      <div className={'topbar' + (hideBars ? ' hide' : '')}>
        <Link to="/app" className="logo">
          {t(BRAND.ar, BRAND.en)}
        </Link>
        {ai}
        <LangSwitch />
      </div>
      <div className="app">
        <aside className={'side' + (hideBars ? ' hide' : '')}>
          <Link to="/app" className="logo">
            {t(BRAND.ar, BRAND.en)}
          </Link>
          <p className="shop">{me.shop.name}</p>
          <nav>
            {[
              ...NAV,
              ...(me.admin
                ? [
                    [
                      '/app/admin',
                      'الإدارة',
                      'Admin',
                      'M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.800-1.200-8-4.500-8-9V6zM9 12l2 2 4-4',
                    ] as (typeof NAV)[number],
                  ]
                : []),
            ].map(([to, ar, en, d_]) => (
              <Link
                key={to}
                to={to}
                className={to === '/app/admin' ? 'adm' : undefined}
                aria-current={
                  (to === '/app' ? path === '/app' || path === '/app/' : path.startsWith(to))
                    ? 'page'
                    : undefined
                }
              >
                <I d={d_} />
                {t(ar, en)}
                {to === '/app' && needs > 0 && <span className="count">{needs}</span>}
              </Link>
            ))}
          </nav>
          <div className="foot">
            {ai}
            <LangSwitch />
            <div className="usage-mini" title={usageText(me.usage, t)}>
              <div className="meter">
                <i style={{ width: Math.min(100, (100 * me.usage.used) / me.usage.max) + '%' }} />
              </div>
              <small>{usageText(me.usage, t)}</small>
            </div>
          </div>
        </aside>
        <main className="main">
          {me.usage.over && page[0] !== 'settings' && (
            <div className="banner" role="alert">
              <strong>
                {t(
                  'انتهى اشتراكك، والزبائن ينتظرون ردك إنت.',
                  'Your plan has ended, so customers are waiting for you.',
                )}
              </strong>
              <Link to="/app/settings" className="btn primary">
                {t('اختار باقة', 'Choose a plan')}
              </Link>
            </div>
          )}
          {page[0] === 'admin' && me.admin ? (
            <Admin />
          ) : page[0] === 'inbox' ? (
            <Inbox id={page[1]} />
          ) : page[0] === 'orders' ? (
            <Orders />
          ) : page[0] === 'products' ? (
            <Products />
          ) : page[0] === 'brain' ? (
            <Knowledge />
          ) : page[0] === 'insights' ? (
            <Insights />
          ) : page[0] === 'settings' ? (
            <Settings />
          ) : page[0] === 'try' ? (
            <TryIt />
          ) : (
            <Today data={d} error={today.error} />
          )}
        </main>
      </div>
    </Me.Provider>
  );
}
