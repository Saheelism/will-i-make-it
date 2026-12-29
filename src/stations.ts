import type { Development, Lines } from './odds.ts';
import { nice } from './i18n.ts';
export type Station = { name: string; eva: string; walk: number; split: boolean; key: string };
export const plain = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const get = async <T,>(name: string): Promise<T> => { const r = await fetch(`./stations/${name}.json`); if (!r.ok) throw new Error(name); return r.json(); };

let index: Promise<Station[]> | undefined, dev: Promise<Development> | undefined;
const shards = new Map<number, Promise<Record<string, Lines>>>();
export const stations = () => (index ??= get<[string, string, number, number?][]>('index').then(l => l.map(([n, eva, walk, split]) => ({ name: nice(n), eva, walk, split: !!split, key: plain(n) }))).catch(e => { index = undefined; throw e; }));
export const development = () => (dev ??= get<Development>('development').catch(e => { dev = undefined; throw e; }));
export async function linesOf(eva: string): Promise<Lines> {
  const s = parseInt(eva, 36) % 128;
  if (!shards.has(s)) shards.set(s, get<Record<string, Lines>>(String(s)).catch(e => { shards.delete(s); throw e; }));
  return (await shards.get(s)!)[eva];
}
/** The list is sorted by traffic, so big stations come first. "munchen", "muenchen" and "hbf mün" all find München Hbf. */
export function search(list: Station[], text: string, most = 30): Station[] {
  const words = plain(text).split(' ').filter(Boolean); if (!words.length) return list.slice(0, most);
  const loose = (s: string) => s.replace(/([aou])e/g, '$1'), hit: [number, Station][] = [];
  list.forEach((s, i) => {
    const parts = s.key.split(' '), soft = parts.map(loose);
    let score = 0;
    for (const w of words) {
      const v = loose(w), at = parts.findIndex((p, j) => p.startsWith(w) || soft[j].startsWith(v));
      if (at < 0) return; score += at * 400 + (parts[at] === w || soft[at] === v ? 0 : 150);
    }
    hit.push([score + i / 4, s]);
  });
  return hit.sort((a, b) => a[0] - b[0]).slice(0, most).map(h => h[1]);
}
