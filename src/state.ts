import { read, write } from './i18n.ts';
export type Change = { eva: string; station: string; a: string; d: string; to: string; change: number; late: number; ahead: number; walk: number | null; way: boolean };
export type Saved = Change & { id: string };
export const start: Change = { eva: '8000261', station: 'München Hbf', a: '*R', d: '*L', to: '', change: 12, late: 5, ahead: 20, walk: null, way: false };
const clamp = (v: unknown, lo: number, hi: number, other: number) => { const n = Math.round(Number(v)); return v !== null && v !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : other; };
const name = (v: unknown, most = 60) => String(v ?? '').replace(/[<>]/g, '').slice(0, most);

export function clean(c: Partial<Change> & Record<string, unknown>): Change | null {
  if (!/^\d{5,9}$/.test(String(c.eva ?? ''))) return null;
  return { eva: String(c.eva), station: name(c.station), a: name(c.a || '*R', 12), d: name(c.d || '*R', 12), to: name(c.to), change: clamp(c.change, 1, 60, 10), late: clamp(c.late, 0, 60, 5), ahead: clamp(c.ahead, 5, 120, 20),
    walk: c.walk === null || c.walk === undefined ? null : clamp(c.walk, 1, 20, 3), way: c.way === true };
}
/** A shared change sits in the part of the address behind #, which browsers never send to a server. */
export const encode = (c: Change) => new URLSearchParams({ s: c.eva, n: c.station, a: c.a, d: c.d, c: String(c.change), ...(c.walk ? { w: String(c.walk) } : {}), ...(c.way ? { l: String(c.late), h: String(c.ahead) } : {}) }).toString();
export function decode(hash: string): Change | null {
  const q = new URLSearchParams(hash.replace(/^#/, '')); if (!q.has('s')) return null;
  return clean({ eva: q.get('s')!, station: q.get('n') ?? '', a: q.get('a') ?? '', d: q.get('d') ?? '', change: q.get('c') as never, walk: q.has('w') ? (q.get('w') as never) : null, late: q.get('l') as never, ahead: q.get('h') as never, way: q.has('l') });
}
const parse = (key: string) => { try { return JSON.parse(read(key) ?? 'null'); } catch { return null; } };
export const last = (): Change | null => { const c = parse('last'); return c ? clean(c) : null; };
export const keepLast = (c: Change) => write('last', JSON.stringify(c));
export const mine = (): Saved[] => { const l = parse('mine'); return Array.isArray(l) ? l.flatMap(x => { const c = clean(x ?? {}); return c ? [{ ...c, id: String(x.id) }] : []; }) : []; };
export const keepMine = (l: Saved[]) => write('mine', JSON.stringify(l.slice(0, 40)));
export const recent = (): [string, string, number][] => { const l = parse('recent'); return Array.isArray(l) ? l.filter(x => Array.isArray(x) && /^\d+$/.test(x[0])) : []; };
export const keepRecent = (s: [string, string, number]) => write('recent', JSON.stringify([s, ...recent().filter(x => x[0] !== s[0])].slice(0, 5)));
