export type Row = Record<string, any>;
export const BRAND = { ar: 'بيّاع', en: 'Bayaa' };

/** Plans count customers served per month, not messages. Edit prices and limits here only. */
export const PLANS = {
  trial: { name: ['تجربة', 'Trial'], customers: 50, usd: 0 },
  starter: { name: ['بداية', 'Starter'], customers: 750, usd: 10 },
  growth: { name: ['نمو', 'Growth'], customers: 1500, usd: 20 },
  pro: { name: ['محترف', 'Pro'], customers: 2500, usd: 30 },
} as const;
export type Plan = keyof typeof PLANS;
export const TRIAL_DAYS = 7;
/** When the shop's plan runs out. Null means no end date. */
export const planEnd = (s: Row): number | null =>
  s.paid_until ?? (s.plan === 'trial' ? s.created_at + TRIAL_DAYS * 864e5 : null);
export const planOver = (s: Row, now: number) => {
  const e = planEnd(s);
  return !!s.suspended || (e !== null && now >= e);
};
export interface Notice {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export const GOVS: [string, string][] = [
  ['بغداد', 'Baghdad'],
  ['البصرة', 'Basra'],
  ['نينوى', 'Nineveh'],
  ['أربيل', 'Erbil'],
  ['السليمانية', 'Sulaymaniyah'],
  ['دهوك', 'Duhok'],
  ['حلبجة', 'Halabja'],
  ['كركوك', 'Kirkuk'],
  ['الأنبار', 'Anbar'],
  ['بابل', 'Babil'],
  ['كربلاء', 'Karbala'],
  ['النجف', 'Najaf'],
  ['واسط', 'Wasit'],
  ['ميسان', 'Maysan'],
  ['ذي قار', 'Dhi Qar'],
  ['المثنى', 'Muthanna'],
  ['القادسية', 'Qadisiyah'],
  ['ديالى', 'Diyala'],
  ['صلاح الدين', 'Salah al-Din'],
];

export interface Info {
  about?: string;
  address?: string;
  hours?: string;
  contact?: string;
  payment?: string;
  returns?: string;
  warranty?: string;
  offers?: string;
  /** governorate (Arabic name) -> fee in IQD. Missing means unknown, so the AI asks the owner. */
  delivery?: Record<string, number>;
  delivery_days?: string;
  /** Optional custom instructions from the shop owner on how the AI should reply. */
  instructions?: string;
}
export const INFO_KEYS = [
  'about',
  'address',
  'hours',
  'contact',
  'payment',
  'returns',
  'warranty',
  'offers',
  'delivery_days',
  'instructions',
] as const;

export interface Decision {
  reply: string;
  interest: number;
  interest_reason: string;
  /** A question the shop information does not answer. */
  unanswered: string | null;
  /** Customer is upset, asks for a person, or the matter needs the owner. */
  handoff: boolean;
  /** Product IDs whose saved photos should be sent right after the reply. */
  send_images?: string[];
  order: {
    items: { product_id: string; variant: string | null; qty: number }[];
    name: string | null;
    phone: string | null;
    governorate: string | null;
    address: string | null;
    confirmed: boolean;
  } | null;
}
export interface BrainInput {
  system: string;
  history: { role: 'user' | 'assistant'; text: string; image?: string }[];
  note?: string;
  ctx: Row;
}
export type Brain = (input: BrainInput) => Promise<Decision>;
