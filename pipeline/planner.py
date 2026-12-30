"""How often regular connections break and what a few more minutes would change.
Usage: python pipeline/planner.py <folder with data-YYYY-MM.parquet> <file with station names and walks> <output folder of the page> <data folder>"""
import glob, json, os, re, shutil, sys, tempfile
import duckdb, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
KEY, SUMS = ['eva', 'a', 'prev', 'd', 'next_eva', 'change_min'], ['n', 'arr_x', 'dep_x', 'm0', 'm1', 'm2', 'm3', 'm4', 'm5', 'lost', 'lost_n']
STATIONS, LEAST, PER_STATION = 500, 200, 40      # busiest stations looked at, fewest cases, connections kept per station


def month(path, walks):
    folder = tempfile.mkdtemp(); con = duckdb.connect(f'{folder}/work.db')
    con.execute(f"CREATE VIEW raw AS SELECT * FROM read_parquet('{path}')")
    con.execute(open(f'{HERE}/clean.sql', encoding='utf8').read())
    con.register('w', walks); con.execute('CREATE TABLE walk_of AS SELECT * FROM w')
    con.execute(open(f'{HERE}/planner.sql', encoding='utf8').read())
    df = con.sql('SELECT * FROM regular').df()
    con.close(); shutil.rmtree(folder)
    if df.empty: raise SystemExit(f'{path}: no connections found')
    print(path, len(df), 'pairs,', int(df.n.sum()), 'cases', flush=True)
    return df


def main(src, index, out, data):
    files = sorted(glob.glob(f'{src}/data-*.parquet'))
    top = json.load(open(index, encoding='utf8'))[:STATIONS]
    walks = pd.DataFrame([(s[0], s[1], s[2]) for s in top], columns=['station', 'main', 'walk'])
    df = pd.concat([month(f, walks) for f in files], ignore_index=True)
    dest = df.sort_values('n').drop_duplicates(KEY, keep='last')[KEY + ['dest']]       # the usual last stop
    g = df.groupby(KEY, as_index=False)[SUMS].sum().merge(dest, on=KEY)
    # the same line to the same last stop, even if a few trains take another way there
    g = g.sort_values('n', ascending=False).groupby(['eva', 'a', 'prev', 'd', 'dest', 'change_min'], as_index=False)[SUMS].sum()
    g = g[(g.n >= LEAST) & ~g.a.str.match(r'S ?\d') & ~g.d.str.match(r'S ?\d')].copy()       # some S-Bahn lines are filed under other types
    g['ran'] = g.n - g.arr_x - g.dep_x
    g['missed'] = g.ran - g.m0
    # not a connection anyone could plan with: mostly cancelled, or trains that ran at other times than planned for months (works)
    odd = (g.ran < g.n / 2) | (g.m0 < 0.1 * g.ran)
    print('left out:', int(odd.sum()), 'connections with', int(g.n[odd].sum()), 'cases'); g = g[~odd].copy()
    assert (g.m0 <= g.m1).all() and (g.m4 <= g.m5).all() and (g.m5 + g.arr_x + g.dep_x <= g.n).all()
    g['wait'] = (g.lost / g.lost_n.where(g.lost_n > 0)).round(1)
    g = g.sort_values('missed', ascending=False)
    months = [re.search(r'data-(\d{4}-\d{2})', f).group(1) for f in files]
    totals = {k: int(g[k].sum()) for k in SUMS}
    kept = g.groupby('eva').head(PER_STATION)
    stations = []
    for name, eva, walk, *_ in top:
        rows = kept[kept.eva == eva]
        if len(rows) < 3: continue
        stations.append(dict(s=name, w=walk, r=[[r.a, r.prev, r.d, r.dest, int(r.change_min), int(r.n), int(r.arr_x), int(r.dep_x), int(r.m0), int(r.m1), int(r.m2), int(r.m3), int(r.m4), int(r.m5),
                                                  None if pd.isna(r.wait) else round(float(r.wait))] for r in rows.itertuples()]))
    json.dump(dict(months=months, left_out=int(odd.sum()), connections=len(g), stations_seen=int(g.eva.nunique()), totals=totals, stations=stations), open(f'{out}/planner.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    names = {s[1]: s[0] for s in top}
    table = g.assign(station=g.eva.map(names)).rename(columns=dict(a='arriving', prev='coming_from', d='departing', dest='towards', change_min='minutes', n='cases', arr_x='arrival_cancelled', dep_x='departure_cancelled', m0='made', wait='extra_wait_if_missed'))
    table = table.rename(columns={f'm{k}': f'made_plus_{k}' for k in range(1, 6)})
    table[['station', 'arriving', 'coming_from', 'departing', 'towards', 'minutes', 'cases', 'arrival_cancelled', 'departure_cancelled', 'made'] + [f'made_plus_{k}' for k in range(1, 6)] + ['extra_wait_if_missed']].to_csv(f'{data}/regular_connections.csv', index=False, encoding='utf-8-sig')
    print(len(g), 'connections at', g.eva.nunique(), 'stations,', len(stations), 'on the page', totals, f"{os.path.getsize(out + '/planner.json') / 1e6:.2f} MB")
    print(g.head(12).to_string())


if __name__ == '__main__': main(*sys.argv[1:5])
