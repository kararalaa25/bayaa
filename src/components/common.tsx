/** Small pieces shared by the dashboard pages. */
import { type ReactNode } from 'react';
import { type Row } from '../../server/types';
import { num } from '../lib';

export function usageText(u: Row, t: (a: string, b: string) => string) {
  if (u.over) return t('الاشتراك منتهي. الرد الآلي متوقف.', 'Your plan has ended. Replies are paused.');
  const d = u.ends_at ? Math.ceil((u.ends_at - Date.now()) / 864e5) : null;
  return (
    t(`${num(u.used)} من ${num(u.max)} زبون`, `${num(u.used)} of ${num(u.max)} customers`) +
    (d !== null && d <= 10 ? t(`، باقي ${d} يوم`, `, ${d} ${d === 1 ? 'day' : 'days'} left`) : '')
  );
}

export const who = (c: Row | null, t: (a: string, b: string) => string) =>
  c?.name ||
  (c?.username ? '@' + c.username : c?.ig_id === 'test' ? t('تجربتك', 'Your test') : t('زبون', 'Customer'));

export const NEED: Record<string, [string, string]> = {
  handoff: ['يريد يحچي وي شخص', 'Wants a person'],
  error: ['ما كدر يوصله الرد', 'A reply could not be sent'],
  trial: ['الاشتراك منتهي، ينتظر ردك', 'Plan ended, waiting for you'],
  quota: ['الباقة خلصت، ينتظر ردك', 'Plan limit reached, waiting for you'],
  media: ['دز رسالة صوتية أو فيديو', 'Sent a voice note or video'],
  question: ['ينتظر جواب منك', 'Waiting for your answer'],
};

export const Head = ({ title, children }: { title: string; children?: ReactNode }) => (
  <header>
    <h1>{title}</h1>
    {children && <div className="row">{children}</div>}
  </header>
);
