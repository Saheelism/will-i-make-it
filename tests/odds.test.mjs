import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import * as o from '../src/odds.ts';
const json = p => JSON.parse(fs.readFileSync(new URL('../' + p, import.meta.url))), shard = e => json(`public/stations/${parseInt(e, 36) % 128}.json`)[e];
const dev = json('public/stations/development.json'), index = json('public/stations/index.json');
const ask = (lines, x) => o.odds({ a: '*R', d: '*R', change: 8, walk: 3, late: 0, ahead: 20, way: false, ...x }, lines, dev);
test('the browser gives the same chance as the Python test', () => { const cases = json('data/odds_cases.json'); assert.ok(cases.length >= 20); for (const c of cases) assert.ok(Math.abs(ask(shard(c.eva), { a: c.arr, d: c.dep, change: c.change, walk: c.walk }).p - c.p) < 0.002, JSON.stringify(c)); });
test('more time never hurts, a longer walk or delay never helps', () => {
  for (const [, e] of index.slice(0, 60)) { const l = shard(e); let last = 0; for (let c = 1; c <= 60; c++) { const p = ask(l, { change: c }).p; assert.ok(p >= last - 1e-9 && p <= 1); last = p; }
    last = 1; for (let w = 1; w <= 20; w++) { const p = ask(l, { walk: w }).p; assert.ok(p <= last + 1e-9); last = p; }
    last = 1; for (const late of [0, 4, 8, 14, 22, 40]) { const p = ask(l, { late, way: true, change: 12 }).p; assert.ok(p <= last + 0.03, `${e} ${late} ${p} ${last}`); last = p; } } });
test('safe time is enough and one minute less is not', () => { for (const [, e] of index.slice(0, 40)) { const at = ask(shard(e), {}).at, s = o.safe(at, 3), best = at(180, 3), goal = Math.min(.95, best - .04); assert.ok(at(s.minutes, 3) >= goal); if (s.minutes > 1) assert.ok(at(s.minutes - 1, 3) < goal); } });
test('every listed station has its lines, and names appear once', () => { assert.ok(index.length > 4000); assert.equal(new Set(index.map(s => s[0])).size, index.length); for (const [n, e, w] of index) { assert.ok(n && w >= 3); const l = shard(e); assert.ok(l && Object.values(l).some(x => x.d) , n); } });
