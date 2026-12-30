"""One-off check 2: do our punctuality figures match the official ones, and how many late stops have a reason?"""
import collections, re
import duckdb
from huggingface_hub import HfApi, hf_hub_download
R='piebro/deutsche-bahn-data'; api=HfApi(); files=api.list_repo_files(R,repo_type='dataset')
m=[hf_hub_download(R,f'monthly_processed_data/data-2026-{i:02d}.parquet',repo_type='dataset',local_dir='m') for i in range(1,10)]
con=duckdb.connect(); con.execute(f"create view v as select *, regexp_extract(id,'^(.*)-\\d+$',1) ride, replace(line_number,' ','') ln from read_parquet({m!r},union_by_name=true)")
off={('RE7','Offenburg','Freiburg'):79.07,('RE8','Heilbronn','Würzburg Hbf'):68.53,('RE10a','Heilbronn','Mannheim Hbf'):62.70,('RE10b','Heilbronn','Mannheim Hbf'):57.18,('RE55','Sigmaringen','Ulm Hbf'):58.45,('RE6a','Reutlingen','Stuttgart Hbf'):53.55,('RB63','Herrenberg','Bad Urach'):93.02,('RB52','Aulendorf','Bad Wurzach'):93.42,('RB42a','Trossingen','Trossingen'):94.63,('RB54','Aulendorf','Pfullendorf'):37.40}
print('line | official 2026 to Sep | ours 3:59 all stops | ours last stop | ours <=5:59 | cancelled stops | stops | rides')
for (l,a,b),o in off.items():
    q=con.execute(f"""with r as (select ride from v where ln='{l}' or ln='{l[:-1] if l[-1] in 'ab' else l}' group by ride having bool_or(station_name like '{a}%') and bool_or(station_name like '%{b}%')),
     s as (select v.*, date_diff('minute',arrival_planned_time,coalesce(arrival_change_time,arrival_planned_time)) d, row_number() over(partition by ride order by train_line_station_num desc) k
       from v where ride in (select ride from r) and arrival_planned_time is not null and coalesce(has_plan_record,true))
     select round(100*avg((d<=3)::int) filter (not arrival_is_canceled),2), round(100*avg((d<=3)::int) filter (k=1 and not arrival_is_canceled),2), round(100*avg((d<=5)::int) filter (not arrival_is_canceled),2), round(100*avg(arrival_is_canceled::int),2), count(*), count(distinct ride) from s""").fetchone()
    print(l,'|',o,'|',*[str(x)+' |' for x in q])
print(con.execute("select ln,count(*) n from v where station_name in ('Heilbronn Hbf','Offenburg','Sigmaringen','Reutlingen Hbf','Aulendorf','Herrenberg') and train_type<>'S' group by 1 order by 2 desc limit 60").fetchall())
print(con.execute("""with x as (select date_diff('minute',arrival_planned_time,coalesce(arrival_change_time,arrival_planned_time)) d, arrival_is_canceled c, train_type t from v where arrival_planned_time is not null and coalesce(has_plan_record,true))
 select t in ('ICE','IC','EC') as long, t='S' as s, round(100*avg((d<=5)::int) filter(not c),2), round(100*avg((d<=3)::int) filter(not c),2), round(100*avg(c::int),2), count(*) from x where t not in ('Bus','STR','U') group by 1,2""").fetchall())
# plan files: operators
p=hf_hub_download(R,'monthly_processed_data_plan/data-2026-09.parquet',repo_type='dataset',local_dir='p')
print(con.execute(f"select train_owner,count(distinct train_number) n from '{p}' where station_name in ('Heilbronn Hbf','Offenburg','Sigmaringen','Reutlingen Hbf','Aulendorf','Herrenberg','Stuttgart Hbf','Karlsruhe Hbf') group by 1 order by 2 desc limit 30").fetchall())
# reasons on one weekday
day=[f for f in files if '/month=9/' in f and '2026' in f and 'date_2026-09-09_' in f]; print(day)
raw=[hf_hub_download(R,f,repo_type='dataset',local_dir='raw') for f in day]
why=collections.defaultdict(collections.Counter)
cur=con.execute(f"select response_data from read_parquet({raw!r},union_by_name=true) where api_name like '%chg%' order by timestamp")
while rows:=cur.fetchmany(300):
    for (x,) in rows:
        for sid,body in re.findall(r'<s id="([^"]+)"[^>]*?>(.*?)</s>',x or '',re.S):
            for c in re.findall(r'<m [^>]*t="d"[^>]*c="(\d+)"',body): why[sid][c]+=1
con.execute('create table w(id varchar,code varchar)'); con.executemany('insert into w values(?,?)',[(k,max(v,key=v.get)) for k,v in why.items()])
print('stops with reason',len(why))
print(con.execute("""with x as (select v.id, ln, train_type t, date_diff('minute',arrival_planned_time,coalesce(arrival_change_time,arrival_planned_time)) d, arrival_is_canceled c from v where arrival_planned_time::date='2026-09-09' and coalesce(has_plan_record,true))
 select case when t in ('ICE','IC','EC') then 'long' when t='S' then 'S' else 'regional' end k, case when c then 'cancelled' when d>=6 then '6+' when d>=4 then '4-5' else 'on time' end g, count(*), round(100*avg((w.code is not null)::int),1) from x left join w using(id) where t not in ('Bus','STR') group by 1,2 order by 1,2""").fetchall())
print(con.execute("""select w.code,count(*) n from v join w using(id) where arrival_planned_time::date='2026-09-09' and train_type not in ('S','ICE','IC','EC') and date_diff('minute',arrival_planned_time,arrival_change_time)>=4 group by 1 order by 2 desc limit 25""").fetchall())
