import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Row } from '../server/types';

/** ---------- Talking to the server. The preview swaps `transport` for one that runs in the page. ---------- */
export const net = {
  transport: (path: string, init: RequestInit) => fetch(path, init) as Promise<Response> | Response,
  memoryRoutes: false,
};
export class ApiError extends Error {
  constructor(
    public code: string,
    public data: Row,
  ) {
    super(code);
  }
}
export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await net.transport('/api' + path, {
      method,
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('offline', {});
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(d.error ?? 'server', d);
  return d;
}

/** ---------- Routes ---------- */
let mem = '/';
const heard = new Set<() => void>();
let memQuery = '';
export const query = () => new URLSearchParams(net.memoryRoutes ? memQuery : location.search);
export const here = () => (net.memoryRoutes ? mem : location.pathname);
export function go(to: string) {
  if (net.memoryRoutes) [mem, memQuery = ''] = to.split('?');
  else history.pushState(null, '', to);
  heard.forEach(f => f());
  window.scrollTo(0, 0);
}
export function usePath() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set(x => x + 1);
    heard.add(f);
    window.addEventListener('popstate', f);
    return () => {
      heard.delete(f);
      window.removeEventListener('popstate', f);
    };
  }, []);
  return here();
}
export function Link({
  to,
  children,
  ...p
}: { to: string; children: ReactNode } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  return (
    <a
      {...p}
      href={net.memoryRoutes ? '#' : to}
      onClick={e => {
        if (e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        go(to);
      }}
    >
      {children}
    </a>
  );
}

/** ---------- Icons ---------- */
export const I = ({ d }: { d: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d={d} />
  </svg>
);
export const ICON = {
  send: 'M12 20V5M5 12l7-7 7 7',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  book: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h4',
  chat: 'M4 5h16v11H9l-5 4z',
};

/** ---------- Light and dark ---------- */
export type Theme = 'system' | 'light' | 'dark';
export const getTheme = (): Theme => {
  try {
    return (localStorage.getItem('theme') as Theme) || 'system';
  } catch {
    return 'system';
  }
};
const night = () => matchMedia('(prefers-color-scheme: dark)');
export function setTheme(v?: Theme) {
  if (v)
    try {
      localStorage.setItem('theme', v);
    } catch {
      /* private mode */
    }
  const x = v ?? getTheme();
  document.documentElement.dataset.theme = x === 'system' ? (night().matches ? 'dark' : 'light') : x;
}
setTheme();
night().addEventListener('change', () => setTheme());

/** ---------- Language ---------- */
export type Lang = 'ar' | 'en';
const L = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (ar: string, en: string) => string }>(
  null!,
);
export const useT = () => useContext(L);
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState<Lang>(() => {
    try {
      return localStorage.getItem('lang') === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);
  const setLang = (l: Lang) => {
    set(l);
    try {
      localStorage.setItem('lang', l);
    } catch {
      /* private mode */
    }
  };
  return (
    <L.Provider value={{ lang, setLang, t: (ar, en) => (lang === 'ar' ? ar : en) }}>{children}</L.Provider>
  );
}
export const LangSwitch = () => {
  const { lang, setLang } = useT();
  return (
    <button className="quiet" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>
      {lang === 'ar' ? 'English' : 'العربية'}
    </button>
  );
};

export const ERR: Record<string, [string, string]> = {
  offline: ['ماكو اتصال بالإنترنت. جرّب مرة ثانية.', 'No connection. Try again.'],
  server: ['صار خلل عدنا. جرّب بعد شوية.', 'Something failed on our side. Try again shortly.'],
  email: ['اكتب بريد إلكتروني صحيح.', 'Enter a valid email address.'],
  password: ['كلمة المرور لازم 8 حروف أو أكثر.', 'Use a password of at least 8 characters.'],
  name: ['اكتب اسمك واسم المتجر.', 'Enter your name and the shop name.'],
  email_taken: ['هذا البريد مسجل. سجّل دخول.', 'That email already has an account. Sign in instead.'],
  login: ['البريد أو كلمة المرور غلط.', 'Wrong email or password.'],
  slow_down: ['محاولات هواية. انتظر ربع ساعة.', 'Too many tries. Wait 15 minutes.'],
  invite: ['رابط الدعوة منتهي. اطلب رابط جديد.', 'This invite has expired. Ask for a new one.'],
  window: [
    'إنستغرام يسمح بالرد خلال 24 ساعة من آخر رسالة للزبون فقط.',
    'Instagram only allows replies for a limited time after the customer’s last message.',
  ],
  disconnected: ['حساب إنستغرام مو مربوط.', 'Instagram is not connected.'],
  send: ['إنستغرام رفض الرسالة. جرّب مرة ثانية.', 'Instagram refused the message. Try again.'],
  trial_over: [
    'انتهى الاشتراك. اختار باقة حتى يرجع يرد.',
    'Your plan has ended. Choose one to switch replies back on.',
  ],
  reset: [
    'الرابط منتهي أو مستخدم. اطلب رابط جديد.',
    'This link has expired or was already used. Ask for a new one.',
  ],
  current: ['كلمة المرور الحالية غلط.', 'The current password is wrong.'],
  stock: ['المخزون ما يكفي لهذا الطلب.', 'There is not enough stock for this order.'],
  status: ['حالة الطلب تغيّرت. حدّث الصفحة.', 'This already changed. Refresh to see it.'],
  product: ['لازم اسم وسعر لكل منتج.', 'A product needs a name and a price.'],
  owner_only: ['هذا التغيير لصاحب المتجر فقط.', 'Only the shop owner can change this.'],
};
const Toast = createContext<(m: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(Toast);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [m, set] = useState<{ m: string; bad: boolean } | null>(null),
    timer = useRef(0);
  const show = useCallback((msg: string, bad = false) => {
    set({ m: msg, bad });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => set(null), 4500);
  }, []);
  return (
    <Toast.Provider value={show}>
      {children}
      <div role="status" className={'toast' + (m ? ' on' : '') + (m?.bad ? ' bad' : '')}>
        {m?.m}
      </div>
    </Toast.Provider>
  );
}
/** Runs an action, reports failure in plain words, and says whether it worked. */
export function useAct() {
  const { t } = useT(),
    toast = useToast();
  return async (f: () => Promise<unknown>, done?: string) => {
    try {
      await f();
      if (done) toast(done);
      return true;
    } catch (e) {
      const m = ERR[(e as ApiError).code] ?? ERR.server;
      toast(t(...m) + ((e as ApiError).data?.product ? ` (${(e as ApiError).data.product})` : ''), true);
      return false;
    }
  };
}

export function useData<T = any>(path: string | null, every = 0) {
  const [data, set] = useState<T | null>(null),
    [error, setErr] = useState(''),
    cur = useRef(path);
  cur.current = path;
  const load = useCallback(async () => {
    if (!path) return;
    try {
      const d = await api<T>(path);
      if (cur.current === path) {
        set(d);
        setErr('');
      }
    } catch (e) {
      if (cur.current === path) setErr((e as ApiError).code);
    }
  }, [path]);
  useEffect(() => {
    set(null);
    void load();
    if (!every) return;
    const id = setInterval(() => {
      if (!document.hidden) void load();
    }, every);
    return () => clearInterval(id);
  }, [load, every]);
  return { data, error, load, set };
}

export const num = (n: number) => n.toLocaleString('en-US');
export function Money({ n }: { n: number }) {
  const { t } = useT();
  return (
    <span className="money">
      <b>{num(n)}</b> {t('د.ع', 'IQD')}
    </span>
  );
}
export function useAgo() {
  const { t, lang } = useT();
  return (ts: number) => {
    const m = Math.max(0, Math.round((Date.now() - ts) / 6e4));
    if (m < 1) return t('الآن', 'now');
    if (m < 60) return t(`قبل ${m} د`, `${m}m ago`);
    if (m < 1440) return t(`قبل ${Math.round(m / 60)} س`, `${Math.round(m / 60)}h ago`);
    return new Date(ts).toLocaleDateString(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB', {
      day: 'numeric',
      month: 'short',
    });
  };
}
export const Me = createContext<{ me: Row; reload: () => void }>(null!);
export const useMe = () => useContext(Me);

export function Loading({ error }: { error?: string }) {
  const { t } = useT();
  if (error)
    return (
      <div className="empty" role="alert">
        <strong>{t(...(ERR[error] ?? ERR.server))}</strong>
      </div>
    );
  return (
    <div className="skel" role="status" aria-label={t('لحظة…', 'Loading…')}>
      {['34px', '150px', '150px', '20px'].map((h, i) => (
        <i key={i} style={{ '--h': h, '--w': i % 3 ? '100%' : '45%' } as React.CSSProperties} />
      ))}
    </div>
  );
}
export function Empty({ title, icon, children }: { title: string; icon?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <I d={icon} />}
      <strong>{title}</strong>
      {children}
    </div>
  );
}
/** A button that shows it is working and cannot be pressed twice. */
export function Btn({
  onClick,
  className = '',
  disabled,
  children,
  ...p
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & { onClick: () => Promise<unknown> }) {
  const [busy, set] = useState(false),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return (
    <button
      type="button"
      {...p}
      className={className + (busy ? ' busy' : '')}
      disabled={disabled || busy}
      onClick={async () => {
        set(true);
        try {
          await onClick();
        } finally {
          if (alive.current) set(false);
        }
      }}
    >
      {children}
    </button>
  );
}
/** Deleting always asks first, naming what will go. */
export function Remove({
  what,
  action,
  label,
  className = 'quiet danger',
  disabled,
  body,
}: {
  what: string;
  action: () => Promise<unknown>;
  label: string;
  className?: string;
  disabled?: boolean;
  body?: string;
}) {
  const { t } = useT(),
    [open, set] = useState(false);
  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={() => set(true)}>
        {label}
      </button>
      {open && (
        <Dialog title={`${label}: ${what}`} onClose={() => set(false)}>
          <div className="form">
            <p>{body ?? t('ما تكدر ترجعه بعدين.', 'This can’t be undone.')}</p>
            <div className="row">
              <Btn
                className="danger"
                onClick={async () => {
                  await action();
                  set(false);
                }}
              >
                {label}
              </Btn>
              <button type="button" onClick={() => set(false)}>
                {t('إلغاء', 'Cancel')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const r = useRef<HTMLDialogElement>(null),
    { t } = useT();
  useEffect(() => {
    r.current?.showModal();
  }, []);
  return (
    <dialog ref={r} onClose={onClose} onClick={e => e.target === r.current && r.current?.close()}>
      <div>
        <header>
          <h2>{title}</h2>
          <button className="quiet" onClick={() => r.current?.close()}>
            {t('إغلاق', 'Close')}
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function Switch({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="switch" onClick={() => set(!on)}>
      <i />
      {label}
    </button>
  );
}

/** The order slip: the one object the whole product is built around. The sheets behind it are the carbon copies. */
export const Book = ({
  children,
  hit,
  gone,
  done,
}: {
  children: ReactNode;
  hit?: boolean;
  gone?: boolean;
  done?: boolean;
}) => (
  <div className={'book' + (hit ? ' hit' : '') + (gone ? ' gone' : '') + (done ? ' done' : '')}>
    {children}
  </div>
);
export function Slip({
  o,
  children,
  stamp,
  hit,
  gone,
}: {
  o: Row;
  children?: ReactNode;
  stamp?: string;
  hit?: boolean;
  gone?: boolean;
}) {
  const { t } = useT(),
    ago = useAgo(),
    total = o.total ?? o.subtotal;
  return (
    <Book hit={hit} gone={gone} done={!!o.status && o.status !== 'new'}>
      <article
        className={'slip ' + (hit ? '' : (o.status ?? ''))}
        aria-label={o.num ? `${t('طلب', 'Order')} ${o.num}` : undefined}
      >
        <header>
          {o.num ? (
            <span className="serial">
              {t('رقم', 'No.')} {String(o.num).padStart(5, '0')}
            </span>
          ) : (
            <strong>{t('وصل طلب', 'Order slip')}</strong>
          )}
          {stamp && !hit ? (
            <b className={'stamp' + (o.status === 'rejected' || o.status === 'returned' ? ' no' : '')}>
              {stamp}
            </b>
          ) : (
            o.created_at && <time>{ago(o.created_at)}</time>
          )}
        </header>
        <ul>
          {o.items.map((i: Row, k: number) => (
            <li key={k}>
              <span>
                {i.name}
                {i.variant ? ` (${i.variant})` : ''}
                {i.qty > 1 ? ` × ${i.qty}` : ''}
              </span>
              <span>{num(i.price * i.qty)}</span>
            </li>
          ))}
          {o.delivery != null && (
            <li>
              <span>
                {t('توصيل', 'Delivery')} {o.governorate}
              </span>
              <span>{num(o.delivery)}</span>
            </li>
          )}
        </ul>
        <p className="sum">
          <span>{t('المجموع', 'Total')}</span>
          <span>
            <b>{num(total)}</b> {t('د.ع', 'IQD')}
          </span>
        </p>
        {(o.name || o.phone || o.governorate) && (
          <p className="to">
            <strong>{o.name}</strong>
            {o.phone && (
              <>
                {' '}
                <a href={'tel:' + o.phone} dir="ltr">
                  {o.phone}
                </a>
              </>
            )}
            <br />
            {[o.governorate, o.address].filter(Boolean).join('، ')}
          </p>
        )}
        {stamp && hit && (
          <b className={'stamp hit' + (o.status === 'rejected' || o.status === 'returned' ? ' no' : '')}>
            {stamp}
          </b>
        )}
        {children}
      </article>
    </Book>
  );
}
