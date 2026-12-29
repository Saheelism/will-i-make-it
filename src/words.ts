import type { Line, Lines, Question } from './odds.ts';
import { mins, nice, t } from './i18n.ts';
import type { Change } from './state.ts';

export const lineName = (n: string) => n === '*R' ? t('Any regional train', 'Ein Regionalzug') : n === '*L' ? t('Any ICE or IC', 'Ein ICE oder IC') : n === '*S' ? t('Any S-Bahn', 'Eine S-Bahn') : n;
export const shortName = (n: string) => n === '*R' ? t('regional train', 'Regionalzug') : n === '*L' ? 'ICE/IC' : n === '*S' ? 'S-Bahn' : n;
export const signName = (n: string) => (n === '*R' ? 'Regional' : shortName(n));
export const places = (l?: Line) => [...new Set(l?.to ?? [])].map(nice).join(t(' or ', ' oder '));
export const walkGuess = (base: number) => ({ run: Math.max(1, Math.round(base * 0.6)), walk: base, luggage: Math.ceil(base * 1.5) });

export type Mood = 'safe' | 'likely' | 'risky' | 'coin' | 'next';
export const mood = (n: number): Mood => (n >= 95 ? 'safe' : n >= 85 ? 'likely' : n >= 65 ? 'risky' : n >= 35 ? 'coin' : 'next');
export const moodText = (m: Mood) => ({ safe: t('Take your time', 'Ganz entspannt'), likely: t('Looks good', 'Sieht gut aus'), risky: t('Risky', 'Riskant'), coin: t('A coin toss', 'Wie Münzwurf'), next: t('Plan for the next one', 'Plan den nächsten ein') })[m];
/** Our guess for the walk: longer where the S-Bahn has its own part of the station and only one of the trains uses it. */
export const walkHere = (s: { walk: number; split: boolean } | undefined, lines: Lines | null | undefined, c: Change) => {
  const isS = (n: string) => (lines?.[n]?.k ?? n[1]) === 'S';
  return s ? s.walk + (s.split && isS(c.a) !== isS(c.d) ? 2 : 0) : 3;
};
export const question = (c: Change, base: number): Question => ({ a: c.a, d: c.d, change: c.change, walk: c.walk ?? base, late: c.late, ahead: c.ahead, way: c.way });
/** Lines of a station in the order people look for them: long-distance, regional, S-Bahn; numbers in order. */
export const sortLines = (lines: Lines, side: 'a' | 'd') => Object.keys(lines).filter(n => !n.startsWith('*') && n !== 'GV' && lines[n][side]).sort((x, y) => 'LRS'.indexOf(lines[x].k) - 'LRS'.indexOf(lines[y].k) || x.localeCompare(y, 'de', { numeric: true }));
export const timeBetween = (c: Change) => c.way ? t(`${mins(c.change)}, ${c.late} late`, `${mins(c.change)}, ${c.late} zu spät`) : mins(c.change);
