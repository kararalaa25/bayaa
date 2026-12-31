/** Reads a product list pasted from Excel or typed by hand. */
import { type Row } from '../server/types';

export function parseRows(s: string): Row[] {
  const latin = (x: string) => x.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660));
  return s
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .map(l => {
      const c = (l.includes('\t') ? l.split('\t') : l.split(/\s*[|;]\s*|\s+[-–]\s+/)).map(x => x.trim());
      const n = (x?: string) => {
        if (!x) return null;
        const m = latin(x).match(/(\d[\d,.]*)\s*(ألف|الف)?/);
        if (!m) return null;
        return Number(m[1].replace(/[,.](?=\d{3})/g, '')) * (m[2] ? 1000 : 1);
      };
      return { name: c[0], price: n(c[1]), stock: n(c[2]), variants: c[3] ?? '' };
    })
    .filter((r, i) => !(i === 0 && r.price === null && s.trim().includes('\n')));
}
