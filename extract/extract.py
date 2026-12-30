"""Step 1: download one month, keep the three lines, and collect the delay reasons of their stops.
Usage: python pipeline/extract.py 2026-01 out"""
import collections, os, re, sys, time
from concurrent.futures import ThreadPoolExecutor
import duckdb
from huggingface_hub import HfApi, hf_hub_download

REPO = 'piebro/deutsche-bahn-data'
month, out = sys.argv[1], sys.argv[2]
year, mon = month.split('-')
os.makedirs(out, exist_ok=True)

def fetch(name):
    for wait in (5, 20, 60, 180, 300):
        try:
            return hf_hub_download(REPO, name, repo_type='dataset', local_dir='raw')
        except Exception as error:                      # the free service limits the number of requests
            print('retry', name, type(error).__name__, flush=True); time.sleep(wait)
    raise SystemExit('could not download ' + name)

con = duckdb.connect()
con.execute(f"CREATE VIEW raw AS SELECT * FROM read_parquet('{fetch(f'monthly_processed_data/data-{month}.parquet')}')")
con.execute(open(os.path.join(os.path.dirname(__file__), 'extract.sql')).read())
con.execute(f"COPY (SELECT * FROM stops ORDER BY ride, num) TO '{out}/stops-{month}.parquet' (COMPRESSION zstd)")
con.execute(f"COPY bad_hours TO '{out}/bad-hours-{month}.csv'")
print(month, con.execute("SELECT line, type, count(DISTINCT ride), count(*) FROM stops GROUP BY ALL ORDER BY 1").fetchall(), flush=True)
rides = {r for (r,) in con.execute("SELECT DISTINCT ride FROM stops").fetchall()}

# Reasons: <m t="d" c="43" ts="..."> inside <s id="..."> of the hourly raw messages.
STOP = re.compile(r'<s id="([^"]+)"[^>]*?>(.*?)</s>', re.S)
MESSAGE = re.compile(r'<m [^>]*?>')
ATTR = re.compile(r'(\w+)="([^"]*)"')
found = collections.defaultdict(lambda: [None, None, 0])
names = [n for n in HfApi().list_repo_files(REPO, repo_type='dataset')
         if n.startswith(f'raw_data/year={year}/month={int(mon)}/')]
print(len(names), 'raw files', flush=True)
def batches(items, size):
    for i in range(0, len(items), size): yield items[i:i + size]
for part in batches(sorted(names), 8):
    with ThreadPoolExecutor(4) as pool: paths = list(pool.map(fetch, part))
    for path in paths:
        rows = con.execute("SELECT response_data FROM read_parquet(?) WHERE api_name LIKE '%chg%' AND contains(response_data, 't=\"d\"')", [path]).fetchall()
        for (xml,) in rows:
            for sid, body in STOP.findall(xml):
                if sid.rsplit('-', 1)[0] not in rides: continue
                seen = set()
                for tag in MESSAGE.findall(body):
                    a = dict(ATTR.findall(tag))
                    if a.get('t') != 'd' or not a.get('c') or a['c'] == '0': continue
                    key = (sid, int(a['c'])); ts = a.get('ts-tts') or a.get('ts') or ''
                    f = found[key]
                    f[0] = min(f[0], ts) if f[0] else ts; f[1] = max(f[1], ts) if f[1] else ts
                    if key not in seen: f[2] += 1; seen.add(key)
        os.remove(path)
con.execute("CREATE TABLE reasons (id VARCHAR, code INTEGER, first_ts VARCHAR, last_ts VARCHAR, times_seen INTEGER)")
if found: con.executemany("INSERT INTO reasons VALUES (?, ?, ?, ?, ?)", [(k[0], k[1], *v) for k, v in found.items()])
con.execute(f"COPY (SELECT * FROM reasons ORDER BY ALL) TO '{out}/reasons-{month}.parquet' (COMPRESSION zstd)")
print(month, 'reasons', len(found), flush=True)
