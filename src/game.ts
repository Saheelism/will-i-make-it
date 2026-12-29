export type Round = {
  id: string; s: string; prev: string; date: string; late: number; prevDep: string;
  a: string; arr: string; arrReal: string | null; d: string; to: string; dep: string; depReal: string | null;
  walk: number; p: number; made: boolean; why: 'made' | 'missed' | 'arrival cancelled' | 'departure cancelled';
};
export type Answer = { id: string; said: boolean };
export const PER_GAME = 10;

/** Minutes from a to b for two clock times, also across midnight. */
export function minutes(a: string, b: string): number {
  const m = (t: string) => { const [h, x] = t.split(':').map(Number); return h * 60 + x; };
  return ((m(b) - m(a) + 720 + 1440) % 1440) - 720;
}

/** Minutes left on the platform after walking over (below zero: too late). Null if a train was cancelled. */
export function spare(r: Round): number | null {
  return r.arrReal && r.depReal ? minutes(r.arrReal, r.depReal) - r.walk : null;
}

/** The model bets on the more likely result. */
export const modelSays = (r: Round) => r.p >= 0.5;

function random(seed: number) { // mulberry32
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}
export function shuffle<T>(list: T[], seed: number): T[] {
  const a = [...list], rnd = random(seed);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const dayNumber = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);

/** Ten rounds for a day, the same for everybody. All rounds are used once before any comes again. */
export function daily(all: Round[], day: number): Round[] {
  const games = Math.max(1, Math.floor(all.length / PER_GAME));
  const order = shuffle(all, 7919 + Math.floor(day / games));
  const at = (day % games) * PER_GAME;
  return order.slice(at, at + PER_GAME);
}
export const extra = (all: Round[], seed: number, not: Set<string>) => {
  const fresh = all.filter(r => !not.has(r.id));
  return shuffle(fresh.length >= PER_GAME ? fresh : all, seed).slice(0, PER_GAME);
};

export function result(rounds: Round[], answers: Answer[]) {
  const you = rounds.map((r, i) => answers[i]?.said === r.made);
  const model = rounds.map(r => modelSays(r) === r.made);
  const n = (x: boolean[]) => x.filter(Boolean).length;
  return { you, model, yours: n(you), models: n(model), caught: rounds.filter(r => r.made).length };
}

/** Times on the picture, in minutes after the planned arrival. */
export function axis(r: Round, open: boolean) {
  const dep = minutes(r.arr, r.dep), expected = r.late;
  const arrReal = open && r.arrReal ? minutes(r.arr, r.arrReal) : null;
  const depReal = open && r.depReal ? minutes(r.arr, r.depReal) : null;
  const all = [0, dep, expected + r.walk, ...(arrReal === null ? [] : [arrReal, arrReal + r.walk]), ...(depReal === null ? [] : [depReal])];
  const low = Math.min(...all), high = Math.max(...all), edge = Math.max(4, (high - low) * 0.42); // room for the times
  const from = low - edge, to = high + edge;
  const x = (m: number) => ((m - from) / (to - from)) * 100;
  return { dep, expected, arrReal, depReal, from, to, x };
}
