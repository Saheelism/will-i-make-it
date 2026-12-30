"""One-off check 3: why do our figures differ from the official ones? RE1 at four stations with published monthly values, RE8 by station."""
import duckdb
from huggingface_hub import hf_hub_download
R='piebro/deutsche-bahn-data'
def get(y,m): return hf_hub_download(R,f'monthly_processed_data/data-{y}-{m:02d}.parquet',repo_type='dataset',local_dir='m')
off={(2025,9):dict(K=(23.1,41.5),P=(68.0,81.7),M=(64.6,79.0),S=(48.0,63.6)),(2025,10):dict(K=(51.6,63.4),P=(67.0,81.4),M=(64.5,79.2),S=(45.6,61.8)),(2025,8):dict(K=(22.4,41.2),P=(67.6,82.0),M=(65.8,80.0),S=(55.3,70.2)),(2025,6):dict(K=(46.3,63.0),P=(68.3,81.0),M=(65.6,78.8),S=(42.0,60.4)),(2025,5):dict(K=(40.7,60.6),P=(73.8,85.8),M=(70.4,83.9),S=(52.5,69.6))}
name=dict(K='Karlsruhe Hbf',P='Pforzheim Hbf',M='Mühlacker',S='Stuttgart Hbf')
con=duckdb.connect()
d="date_diff('minute',arrival_planned_time,coalesce(arrival_change_time,arrival_planned_time))"
print('month station | official 3:59 5:59 | ours d<=2 d<=3 d<=4 d<=5 d<=6 | n, cancelled %, share d=0, types')
for (y,m),v in sorted(off.items()):
    p=get(y,m)
    for k,(a,b) in v.items():
        q=con.execute(f"""select {','.join(f'round(100*avg(({d}<={i})::int) filter(not arrival_is_canceled),1)' for i in (2,3,4,5,6))}, count(*), round(100*avg(arrival_is_canceled::int),1), round(100*avg(({d}=0)::int),1), string_agg(distinct train_type,',')
          from '{p}' where station_name='{name[k]}' and replace(line_number,' ','') in ('RE1','1') and train_type in ('RE','GABW','GARE','ARV','MEX','IRE') and arrival_planned_time is not null""").fetchone()
        print(y,m,name[k],'|',a,b,'|',*q)
print(con.execute(f"select station_name,train_type,line_number,count(*) from '{get(2025,10)}' where station_name in ('Karlsruhe Hbf','Pforzheim Hbf','Mühlacker') group by all order by 4 desc limit 30").fetchall())
for m in (3,6,9):
    p=get(2026,m)
    print(2026,m,con.execute(f"select station_name,round(100*avg(({d}<=3)::int) filter(not arrival_is_canceled),1) p3,round(100*avg(({d}<=4)::int) filter(not arrival_is_canceled),1) p4,round(100*avg(({d}<=5)::int) filter(not arrival_is_canceled),1) p5,count(*) n,round(100*avg(arrival_is_canceled::int),1) x from '{p}' where replace(line_number,' ','')='RE8' and station_name in ('Stuttgart Hbf','Bietigheim-Bissingen','Ludwigsburg','Heilbronn Hbf','Neckarsulm','Osterburken','Lauda','Würzburg Hbf') and arrival_planned_time is not null group by 1 order by 1").fetchall())
