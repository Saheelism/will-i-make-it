"""Delay profiles for every station and line: read them, test them, publish them for the website.
The same small calculation runs in the browser (src/odds.ts); tests/odds.test.mjs compares the two."""
import json, os, shutil
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression

CLASSES = [range(0, 1), range(1, 2), range(2, 3), range(3, 4), range(4, 5), range(5, 6), range(6, 8), range(8, 11),
           range(11, 16), range(16, 21), range(21, 31), range(31, 61), range(61, 91)]
N, LEAN = len(CLASSES), 50          # LEAN: a line with few trains leans towards the average of its kind, as if by 50 trains
SPREAD = np.zeros((N, 91))
for i, r in enumerate(CLASSES): SPREAD[i, list(r)] = 1 / len(r)
SHARDS, LEAST = 128, 40


def read(con): return {t: con.execute(f'SELECT * FROM {t}').df() for t in ('dep_profile', 'arr_profile', 'development', 'gaps')}


def one_station(parts):
    """Big stations have several numbers, for example for the S-Bahn tunnel and the main hall. People see one station.
    Returns new parts with one number per name, the map from old to new numbers and the numbers that had several parts."""
    d = pd.concat([p['dep_profile'] for p in parts]).dropna(subset=['station'])
    d = d.assign(main=d.n * np.where(d.kind == 'S', 1e-6, 1)).groupby(['station', 'eva']).main.sum().reset_index().sort_values('main', ascending=False)
    first = d.drop_duplicates('station').set_index('station').eva
    new = {e: first[s].lstrip('0') for s, e in zip(d.station, d.eva)}
    move = lambda t: t.assign(eva=t.eva.map(new)).dropna(subset=['eva'])
    return [{k: move(v) if 'eva' in v else v for k, v in p.items()} for p in parts], new, {new[e] for e in d[d.duplicated('station')].eva}


def shares(parts, which):
    """Table [cancelled, 13 delay classes] for every station and line, plus one line per station and kind ('*R', '*L', '*S')."""
    d = pd.concat([p[which] for p in parts])
    d = pd.concat([d, d.assign(name='*' + d.kind)])
    w = d.pivot_table(index=['eva', 'kind', 'name'], columns='class', values='n', aggfunc='sum', fill_value=0).reindex(columns=range(-1, N), fill_value=0)
    n = w.sum(axis=1)
    usual = w.groupby('kind').sum(); usual = usual.div(usual.sum(axis=1), axis=0)
    lean = usual.loc[w.index.get_level_values('kind')].to_numpy()
    return pd.DataFrame((w.to_numpy() + LEAN * lean) / (n.to_numpy()[:, None] + LEAN), index=w.index), n


def development(parts):
    """[kind][minutes ahead][late now] -> cancelled share and the chance of every change of the delay from -20 to +40 minutes."""
    d = pd.concat([p['development'] for p in parts]).groupby(['kind', 'ahead', 'late', 'change'], dropna=False).n.sum().reset_index()
    out = {}
    for (k, a, l), g in d.groupby(['kind', 'ahead', 'late']):
        v = np.zeros(61); ok = g.change.notna(); np.add.at(v, g.change[ok].astype(int).to_numpy() + 20, g.n[ok].to_numpy())
        if v.sum() >= 30: out[k, a, l] = (g.n[~ok].sum() / g.n.sum(), v / v.sum())
    found = dict(out)                       # rare cases without enough trains borrow the closest one
    for k in 'RLS':
        for a in range(5):
            for l in range(8):
                if (k, a, l) not in out and found:
                    out[k, a, l] = found[min(found, key=lambda f: (3 * abs(f[2] - l) + abs(f[1] - a) + (f[0] != k), f))]
    return out


late_class = lambda d: np.select([d <= 0, d <= 2, d <= 5, d <= 10, d <= 15, d <= 25, d <= 45], range(7), 7)
ahead_class = lambda m: np.select([m <= 10, m <= 20, m <= 40, m <= 80], range(4), 4)


def chance(arr, dep, change, walk):
    """arr: cancelled share and chances for 0..n minutes late; dep the same. One row per question."""
    xa, pa = arr; xd, pd_ = dep
    stay = np.concatenate([np.cumsum(pd_[:, ::-1], axis=1)[:, ::-1], np.zeros((len(pd_), 1))], axis=1)     # chance the train leaves m minutes late or more
    need = (walk - change)[:, None] + np.arange(pa.shape[1])[None, :]
    return (1 - xa) * (1 - xd), (pa * np.take_along_axis(stay, np.clip(need, 0, 91), axis=1)).sum(axis=1)


def lookup(tab, eva, kind, name):
    m = tab.reindex(pd.MultiIndex.from_arrays([eva, kind, name])); star = tab.reindex(pd.MultiIndex.from_arrays([eva, kind, '*' + kind]))
    usual = tab.groupby('kind').mean().reindex(kind)
    v = m.to_numpy().copy(); s = star.to_numpy(); u = usual.to_numpy()
    v = np.where(np.isnan(v), s, v); v = np.where(np.isnan(v), u, v)
    x = v[:, 0]; return x, (v[:, 1:] / v[:, 1:].sum(axis=1, keepdims=True)) @ SPREAD


def on_the_way(dev, kind, ahead, late):
    x, p = np.zeros(len(kind)), np.zeros((len(kind), 131)); late = np.clip(late, 0, 90)
    for key, (cx, v) in dev.items():
        i = np.flatnonzero((kind == key[0]) & (ahead_class(ahead) == key[1]) & (late_class(late) == key[2])); x[i] = cx
        for j, c in enumerate(range(-20, 41)): np.add.at(p, (i, np.clip(late[i] + c, 0, 130)), v[j])
    return x, p


def straighten(cal, runs, p):
    """Late trains wait for late trains, so real chances differ a little from the plain sum. Two numbers, learned from earlier months, correct that."""
    p = np.clip(p, 1e-4, 1 - 1e-4)
    return runs / (1 + np.exp(-(cal[0] + cal[1] * np.log(p / (1 - p)))))


def measure(y, p):
    b = np.minimum((p * 10).astype(int), 9)
    return dict(brier=round(float(((p - y) ** 2).mean()), 4), right=round(float(((p >= .5) == y).mean()), 4), said=round(float(p.mean()), 4), happened=round(float(y.mean()), 4),
                calibration=[dict(said=round(float(p[b == i].mean()), 3), happened=round(float(y[b == i].mean()), 3), n=int((b == i).sum())) for i in range(10) if (b == i).sum() >= 30])


def ask(te, dep, arr, dev, seed):
    """Real changes as questions to the tool, with a random walk because people can set their own. Returns both ways of asking and the truth."""
    te = te.sample(min(len(te), 200_000), random_state=seed)
    walk = np.random.default_rng(seed).choice([1, 2, 3, 5, 7, 10], len(te))
    real = (te.dep_real - te.arr_real).dt.total_seconds().to_numpy() / 60
    ran = (~te.arr_x & ~te.dep_x).to_numpy(); y = ran & (np.nan_to_num(real, nan=-999) >= walk)
    change, col = te.change_min.to_numpy(), lambda c: te[c].astype(str).to_numpy(dtype=object)
    d = lookup(dep, col('eva'), col('d_kind'), col('d_name'))
    plan = chance(lookup(arr, col('eva'), col('a_kind'), col('a_name')), d, change, walk)
    way = chance(on_the_way(dev, col('a_kind'), te.leg_min.to_numpy(), te.late_prev.to_numpy()), d, change, walk)
    return dict(plan=plan, way=way), y, ran


def learn_and_test(parts, train, te):
    """Learn from the earlier months, test on the later ones."""
    parts, new, _ = one_station(parts)
    move = lambda df: df.assign(eva=df.eva.map(new)).dropna(subset=['eva'])
    dep, arr, dev = shares(parts, 'dep_profile')[0], shares(parts, 'arr_profile')[0], development(parts)
    q, y, ran = ask(move(train), dep, arr, dev, 2); cal = {}
    for k, (_, p) in q.items():
        p = np.clip(p[ran], 1e-4, 1 - 1e-4)
        m = LogisticRegression(C=1e6).fit(np.log(p / (1 - p))[:, None], y[ran]); cal[k] = [round(float(m.intercept_[0]), 4), round(float(m.coef_[0, 0]), 4)]
    q, y, _ = ask(move(te), dep, arr, dev, 1)
    return dict(n=len(y), planning=measure(y, straighten(cal['plan'], *q['plan'])), on_the_way=measure(y, straighten(cal['way'], *q['way'])), always=round(float((1 - y).mean()), 4)), cal


def publish(parts, cal, folder, out):
    parts, _, split = one_station(parts)
    (dep, dn), (arr, an), dev = shares(parts, 'dep_profile'), shares(parts, 'arr_profile'), development(parts)
    names = parts[-1]['dep_profile'].drop_duplicates('eva').set_index('eva').station
    gaps = parts[-1]['gaps']; gaps = gaps[gaps.n >= 8].sort_values('n', ascending=False)
    to = gaps.groupby(['eva', 'name']).agg(dest=('dest', lambda x: list(x[:2])), gap=('gap', 'first'))
    pm = lambda row: [int(round(v * 1000)) for v in row]
    stations = {}
    for tab, n, key in ((dep, dn, 'd'), (arr, an, 'a')):
        for (eva, kind, name), row, count in zip(tab.index, tab.to_numpy(), n.to_numpy()):
            if eva in names.index and count >= LEAST: stations.setdefault(eva, {}).setdefault(name, {'k': kind})[key] = pm(row)
    for eva, lines in stations.items():
        for name, l in lines.items():
            if (eva, name) in to.index:
                t = to.loc[(eva, name)]; l['to'] = t.dest
                if t.gap == t.gap and t.gap <= 240: l['g'] = int(round(t.gap))
    traffic = dn[~dn.index.get_level_values('name').str.startswith('*')].groupby('eva').sum()
    # walk: suggestion only, people change it in the tool. Judged by all trains that are not S-Bahn
    big = set(dn[dn.index.get_level_values('name').isin(['*R', '*L'])].groupby('eva').sum().nlargest(30).index)
    shutil.rmtree(folder, ignore_errors=True); os.makedirs(folder)
    dump = lambda name, x: json.dump(x, open(f'{folder}/{name}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    for s in range(SHARDS): dump(s, {e: l for e, l in stations.items() if int(e, 36) % SHARDS == s})
    index = sorted(((names[e], e, 5 if e in big or e in split else 3, int(traffic.get(e, 0))) for e in stations if any(not n.startswith('*') for n in stations[e])), key=lambda x: -x[3])
    dump('index', [[n, e, w] + [1] * (e in split) for n, e, w, _ in index])        # 1: the station has separate parts
    dump('development', {'cal': cal} | {f'{k}{a}{l}': [int(round(x * 1000))] + [int(round(v * 1000)) for v in p] for (k, a, l), (x, p) in dev.items()})
    # questions with answers, to check the calculation in the browser against this one
    rng, cases = np.random.default_rng(3), []
    ok = [(e, d, a) for e in list(stations)[:400] for d in stations[e] if 'd' in stations[e][d] for a in list(stations[e])[:2] if 'a' in stations[e][a]]
    for i in rng.choice(len(ok), min(40, len(ok)), replace=False):
        e, d, a = ok[i]; c, w = int(rng.integers(2, 25)), int(rng.integers(1, 9)); L = stations[e]
        tab = lambda v: (np.array([v[0] / sum(v)]), (np.array([v[1:]]) / sum(v[1:])) @ SPREAD)
        cases.append(dict(eva=e, dep=d, arr=a, change=c, walk=w, p=round(float(straighten(cal['plan'], *chance(tab(L[a]['a']), tab(L[d]['d']), np.array([c]), np.array([w])))[0]), 4)))
    json.dump(cases, open(f'{out}/odds_cases.json', 'w'), indent=0)
    print(len(index), 'stations,', sum(len(l) for l in stations.values()), 'lines')
