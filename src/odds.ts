/** How likely a change of trains works. Same calculation as pipeline/profiles.py, checked against it in the tests. */
export type Kind = 'R' | 'L' | 'S';
export type Line = { k: Kind; d?: number[]; a?: number[]; to?: string[]; g?: number };
export type Lines = Record<string, Line>;
export type Development = Record<string, number[]> & { cal: { plan: number[]; way: number[] } };
export type Question = { a: string; d: string; change: number; walk: number; late: number; ahead: number; way: boolean };
type Chances = { x: number; p: number[] };          // cancelled share, then the chance of being 0, 1, 2 ... minutes late

const CLASSES: [number, number][] = [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 7], [8, 10], [11, 15], [16, 20], [21, 30], [31, 60], [61, 90]];
export function spread(row: number[]): Chances {
  const all = row.reduce((s, v) => s + v, 0), runs = all - row[0], p = new Array(91).fill(0);
  CLASSES.forEach(([from, to], i) => { for (let m = from; m <= to; m++) p[m] = row[i + 1] / runs / (to - from + 1); });
  return { x: row[0] / all, p };
}
const classOf = (v: number, limits: number[]) => { const i = limits.findIndex(l => v <= l); return i < 0 ? limits.length : i; };
export function onTheWay(dev: Development, kind: Kind, ahead: number, late: number): Chances {
  const row = dev[`${kind}${classOf(ahead, [10, 20, 40, 80])}${classOf(late, [0, 2, 5, 10, 15, 25, 45])}`];
  const sum = row.slice(1).reduce((s, v) => s + v, 0), p = new Array(131).fill(0);
  row.slice(1).forEach((v, i) => { p[Math.min(130, Math.max(0, Math.max(0, late) + i - 20))] += v / sum; });
  return { x: row[0] / 1000, p };
}
export function chance(arr: Chances, dep: Chances, change: number, walk: number, [a, b]: number[]): number {
  const stay = new Array(92).fill(0); for (let m = 90; m >= 0; m--) stay[m] = stay[m + 1] + dep.p[m];   // leaves m minutes late or more
  let s = 0; arr.p.forEach((v, late) => { s += v * stay[Math.min(91, Math.max(0, walk - change + late))]; });
  // Late trains often meet late trains. Two numbers learned from earlier months correct the plain sum for that.
  s = Math.min(1 - 1e-4, Math.max(1e-4, s));
  return ((1 - arr.x) * (1 - dep.x)) / (1 + Math.exp(-(a + b * Math.log(s / (1 - s)))));
}

/** A line's own record, or the station's average for that kind of train. */
function record(lines: Lines, name: string, side: 'a' | 'd'): number[] {
  const kind = lines[name]?.k ?? (name.startsWith('*') ? name[1] : 'R');
  return lines[name]?.[side] ?? lines['*' + kind]?.[side] ?? Object.values(lines).find(l => l[side])![side]!;
}
export function odds(q: Question, lines: Lines, dev: Development) {
  const arr = q.way ? onTheWay(dev, lines[q.a]?.k ?? 'R', q.ahead, q.late) : spread(record(lines, q.a, 'a')), dep = spread(record(lines, q.d, 'd'));
  const at = (change: number, walk: number) => chance(arr, dep, change, walk, q.way ? dev.cal.way : dev.cal.plan);
  return { p: at(q.change, q.walk), at, cancelled: 1 - (1 - arr.x) * (1 - dep.x), depCancelled: dep.x };
}
/** Fewest minutes between the trains that are worth it: 95 of 100, or close to the best possible where many trains are cancelled. */
export function safe(at: (change: number, walk: number) => number, walk: number) {
  const best = at(180, walk), goal = Math.min(0.95, best - 0.04), of = Math.round(best * 100);
  for (let c = 1; c <= 180; c++) if (at(c, walk) >= goal) return { minutes: c, of100: Math.round(at(c, walk) * 100), best: of };
  return { minutes: 180, of100: of, best: of };
}
