import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import * as g from '../src/game.ts';
const base = { id: 'a', s: 'S', prev: 'P', date: '2026-11-03', late: 5, prevDep: '13:40', a: 'RE 1', arr: '14:05', arrReal: '14:08', d: 'ICE 2', to: 'T', dep: '14:14', depReal: '14:16', walk: 5, p: .6, made: true, why: 'made' };
const many = Array.from({ length: 60 }, (_, i) => ({ ...base, id: 'r' + i }));
test('minutes work across midnight', () => { assert.equal(g.minutes('23:55', '00:10'), 15); assert.equal(g.minutes('00:10', '23:55'), -15); assert.equal(g.minutes('14:05', '14:14'), 9); });
test('spare minutes subtract the walk', () => { assert.equal(g.spare(base), 3); assert.equal(g.spare({ ...base, depReal: null }), null); });
test('daily game is the same for everyone and uses all rounds before repeating', () => {
  assert.deepEqual(g.daily(many, 600), g.daily(many, 600));
  const seen = new Set(); for (let d = 600; d < 606; d++) g.daily(many, d).forEach(r => seen.add(r.id)); assert.equal(seen.size, 60); });
test('extra game avoids rounds already played', () => { const not = new Set(many.slice(0, 40).map(r => r.id)); g.extra(many, 1, not).forEach(r => assert.ok(!not.has(r.id))); });
test('result compares player and model', () => {
  const rs = [base, { ...base, made: false }]; const r = g.result(rs, [{ id: 'a', said: true }, { id: 'a', said: false }]);
  assert.equal(r.yours, 2); assert.equal(r.models, 1); });
test('axis keeps every time inside the picture', () => { for (const o of [false, true]) { const a = g.axis({ ...base, arrReal: '15:20' }, o); for (const m of [0, a.dep, a.expected, a.arrReal ?? 0, a.depReal ?? 0]) assert.ok(a.x(m) > 0 && a.x(m) < 100); } });
test('published rounds agree with their own times', () => {
  const { rounds } = JSON.parse(fs.readFileSync(new URL('../data/rounds.json', import.meta.url)));
  assert.ok(rounds.length >= 100); assert.equal(new Set(rounds.map(r => r.id)).size, rounds.length);
  for (const r of rounds) { const s = g.spare(r); assert.equal(r.made, s !== null && s >= 0, r.id); assert.ok(r.p >= 0 && r.p <= 1); assert.ok(g.minutes(r.arr, r.dep) >= r.walk); } });
