"""Clean the train records, train the prediction model, test it on later months and write the game's files.
Usage: python pipeline/run.py <folder with data-YYYY-MM.parquet> <output folder>"""
import glob, hashlib, json, os, re, shutil, sys, tempfile
import duckdb, numpy as np, pandas as pd
import profiles
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import brier_score_loss, roc_auc_score

HERE = os.path.dirname(os.path.abspath(__file__))
LONG = {'ICE', 'IC', 'EC', 'ECE', 'NJ', 'FLX', 'TGV', 'RJ', 'RJX', 'EN', 'D', 'ES', 'EST', 'EUR', 'THA', 'WB'}
NUM = ['late_prev', 'leg_min', 'change_min', 'walk_min', 'spare', 'spare_now', 'hour', 'weekday',
       'arr_long', 'dep_long', 'trains', 'st_arr', 'st_dep']
TEST_MONTHS, ROUNDS = 2, 600
MIN_STATION = 400
SAMPLE = 500_000                # arrivals looked at per month


def month(path): return re.search(r'data-(\d{4}-\d{2})', path).group(1)


def load(path):
    db = f'{tempfile.mkdtemp()}/work.db'                 # on disk, so large months do not fill the memory
    con = duckdb.connect(db)
    con.execute(f"SET VARIABLE sample = {SAMPLE}")
    con.execute(f"CREATE VIEW raw AS SELECT * FROM read_parquet('{path}')")
    for f in ('clean', 'connections', 'profiles'):
        con.execute(open(f'{HERE}/{f}.sql', encoding='utf8').read())
    info = dict(month=month(path), stops=con.execute('SELECT count(*) FROM stops').fetchall()[0][0],
                hours_left_out=con.execute('SELECT count(*) FROM bad_hours').fetchall()[0][0])
    df = con.sql('SELECT * FROM connections').df()
    info['connections'] = len(df)
    parts = profiles.read(con)
    con.close(); shutil.rmtree(os.path.dirname(db))
    print(info, df.outcome.value_counts(normalize=True).round(3).to_dict(), flush=True)
    return df.assign(month=info['month']), info, parts


def features(df, station=None):
    df = df.copy()
    df['spare'] = df.change_min - df.walk_min
    df['spare_now'] = df.spare - df.late_prev          # minutes left if nothing changes any more
    df['hour'], df['weekday'] = df.arr_plan.dt.hour, df.arr_plan.dt.weekday
    df['arr_long'], df['dep_long'] = df.a_type.isin(LONG).astype(int), df.d_type.isin(LONG).astype(int)
    if station is not None:                             # typical behaviour of each station, from training months only
        df = df.merge(station, on='eva', how='left')
    return df


def station_table(train):
    t = train.assign(gain=(train.arr_real - train.arr_plan).dt.total_seconds() / 60 - train.late_prev,
                     dep_late=(train.dep_real - train.dep_plan).dt.total_seconds() / 60)
    g = t.groupby('eva').agg(n=('gain', 'size'), a=('gain', lambda x: x.clip(-15, 30).sum()), b=('dep_late', lambda x: x.clip(0, 60).sum()))
    k, ma, mb = 50, t.gain.clip(-15, 30).mean(), t.dep_late.clip(0, 60).mean()   # small stations lean towards the average
    return pd.DataFrame(dict(st_arr=(g.a + k * ma) / (g.n + k), st_dep=(g.b + k * mb) / (g.n + k))).reset_index()


def calibration(y, p):
    b = np.minimum((p * 10).astype(int), 9)
    return [dict(said=round(float(p[b == i].mean()), 3), happened=round(float(y[b == i].mean()), 3), n=int((b == i).sum()))
            for i in range(10) if (b == i).sum() >= 30]


def scores(y, p): return dict(right=round(float(((p >= .5) == y).mean()), 4), brier=round(float(brier_score_loss(y, p)), 4))


def label(t, n, l):
    if t in LONG or not isinstance(l, str) or not l: return f'{t} {n}'
    return l if re.match(r'[A-Za-z]', l) else f'{t} {l}'


def pick_rounds(test):
    """Same number of rounds from each probability band, so there are easy and hard ones.
    Chosen by the predicted chance only, never by the result, so the comparison with the player stays fair."""
    s_train = lambda c: test[c].fillna('').str.match(r'S ?\d')           # a few S-Bahn lines are filed under other types
    t = test[(test.trains >= test.trains.quantile(.6)) & test.p.between(.08, .94) & (test.late_prev >= 0) & (test.late_prev <= test.change_min + 10)
             & ~s_train('a_line') & ~s_train('d_line')
             & test.arr_plan.dt.hour.between(5, 23)].copy()
    t['band'] = (t.p * 6).astype(int)
    t['key'] = [hashlib.sha1((a + d).encode()).hexdigest() for a, d in zip(t.a_id, t.d_id)]
    t = t.sort_values('key')
    t = t[t.groupby(['band', 'station']).cumcount() < 3]
    t = t.groupby('band').head(ROUNDS // 6)
    out = []
    for r in t.itertuples():
        m = lambda x: x.strftime('%H:%M')
        out.append(dict(id=r.key[:8], s=r.station, prev=r.prev_station, date=r.arr_plan.strftime('%Y-%m-%d'), late=int(r.late_prev),
                        prevDep=m(r.prev_dep), a=label(r.a_type, r.a_number, r.a_line), arr=m(r.arr_plan),
                        arrReal=None if r.arr_x else m(r.arr_real), d=label(r.d_type, r.d_number, r.d_line), to=r.d_dest, dep=m(r.dep_plan),
                        depReal=None if r.dep_x else m(r.dep_real), walk=int(r.walk_min), p=round(float(r.p), 2), made=bool(r.made), why=r.outcome))
    return out


def main(src, out):
    files = sorted(glob.glob(f'{src}/data-*.parquet'), key=month)
    frames, info, parts = zip(*[load(f) for f in files])
    df = pd.concat(frames, ignore_index=True)
    months = sorted(df.month.unique())
    n_test = min(TEST_MONTHS, max(1, len(months) - 1))
    test_m = months[-n_test:]
    # the station features come from the first training months' own data; the tested months are never used
    train, test = df[~df.month.isin(test_m)], df[df.month.isin(test_m)]
    if train.empty: raise SystemExit('need at least two months')
    st = station_table(train)
    tr, te = features(train, st), features(test, st).reset_index(drop=True)
    model = HistGradientBoostingClassifier(max_iter=300, learning_rate=.06, max_leaf_nodes=31, min_samples_leaf=200,
                                           l2_regularization=1., early_stopping=True, random_state=1).fit(tr[NUM], tr.made)
    te['p'] = model.predict_proba(te[NUM])[:, 1]
    y = te.made.to_numpy()
    rule = (te.spare_now >= 0).to_numpy().astype(float)
    report = dict(months=list(months), tested=list(test_m), info=list(info), connections=len(df), tested_n=len(te),
                  made=round(float(y.mean()), 4), model=scores(y, te.p.to_numpy()), auc=round(float(roc_auc_score(y, te.p)), 4),
                  timetable=scores(y, np.ones(len(y))), simple_rule=scores(y, rule), calibration=calibration(y, te.p.to_numpy()),
                  outcomes={k: int(v) for k, v in te.outcome.value_counts().items()})
    # the tool: delay profiles, tested on the same later months, then published from all months
    report['tool'], cal = profiles.learn_and_test([p for m, p in zip(months, parts) if m not in test_m], train, te)
    profiles.publish(list(parts), cal, f'{out}/../public/stations' if out != '/tmp/fkout' else f'{out}/stations', out)
    df = features(df)
    df['spare_band'] = pd.cut(df.spare, [-1, 0, 2, 4, 7, 11, 30], labels=['0', '1–2', '3–4', '5–7', '8–11', '12+']).astype(str)
    agg = lambda by, least: (df.groupby(by).agg(n=('made', 'size'), made=('made', 'mean')).query('n >= @least').round(4).reset_index())
    report['by_spare'] = agg('spare_band', 100).to_dict('records')
    report['by_hour'] = agg('hour', 100).to_dict('records')
    report['by_month'] = agg('month', 100).to_dict('records')
    # the question of the game: minutes left if the train stays exactly as late as it is now
    df['now'] = df.spare_now.clip(-15, 20)
    report['by_now'] = agg('now', 100).to_dict('records')
    df['arriving'] = np.where(df.a_type.isin(LONG), 'long-distance', 'regional')
    df['departing'] = np.where(df.d_type.isin(LONG), 'long-distance', 'regional')
    report['by_type'] = agg(['arriving', 'departing'], 100).to_dict('records')
    # fair comparison of stations: only changes with 5 to 11 minutes to spare, at the busiest stations
    big = df.groupby('station').trains.max().nlargest(60).index
    f = df[df.station.isin(big) & df.spare.between(5, 11)]
    g = f.groupby('station').agg(n=('made', 'size'), made=('made', 'mean')).query('n >= @MIN_STATION').round(4).reset_index()
    report['by_station'] = g.sort_values('made').to_dict('records')
    rounds = pick_rounds(te)
    os.makedirs(out, exist_ok=True)
    json.dump(dict(tested=list(test_m), rounds=rounds), open(f'{out}/rounds.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    json.dump(report, open(f'{out}/report.json', 'w'), ensure_ascii=False, indent=1)
    # table for Power BI or Excel: one row per month, station, kind of trains and minutes to spare
    powerbi = df.groupby(['month', 'station', 'arriving', 'departing', 'spare_band']).agg(connections=('made', 'size'), made=('made', 'sum')).reset_index()
    powerbi = powerbi[powerbi.station.map(df.station.value_counts()) >= 1000]
    powerbi.to_csv(f'{out}/connections_for_powerbi.csv', index=False, encoding='utf-8-sig')
    print(json.dumps({k: report[k] for k in ('months', 'tested', 'tool', 'connections', 'tested_n', 'made', 'model', 'auc', 'timetable', 'simple_rule', 'outcomes')}, indent=1), len(rounds), 'rounds')


if __name__ == '__main__': main(*sys.argv[1:3])
