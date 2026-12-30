"""One-off check 4: can the analysis methods answer the business questions with this data?"""
import collections, re
import duckdb, numpy as np, pandas as pd
from huggingface_hub import HfApi, hf_hub_download
R='piebro/deutsche-bahn-data'
f=[hf_hub_download(R,f'monthly_processed_data/data-2026-{i:02d}.parquet',repo_type='dataset',local_dir='m') for i in range(1,12)]
con=duckdb.connect()
con.execute(f"""create table s as with v as (select *, regexp_extract(id,'^(.*)-\\d+$',1) ride, replace(line_number,' ','') ln from read_parquet({f!r},union_by_name=true))
 select ride, ln, train_line_station_num num, station_name st, train_number no, arrival_planned_time ap, departure_planned_time dp, arrival_is_canceled ax, departure_is_canceled dx,
 date_diff('minute',arrival_planned_time,coalesce(arrival_change_time,arrival_planned_time)) ad, date_diff('minute',departure_planned_time,coalesce(departure_change_time,departure_planned_time)) dd
 from v where ln in ('RE8','RE10a','RE10b') and coalesce(has_plan_record,true) and not coalesce(is_additional_stop,false) and train_type in ('RE','ARV','GARE','SBS','SWE','NWB','MEX','GABW') qualify row_number() over(partition by id order by train_line_station_num)=1""")
print(con.execute("select ln,count(*),count(distinct ride),min(coalesce(ap,dp)),max(coalesce(ap,dp)) from s group by 1").fetchall())
d=con.execute("select * from s order by ride,num").df(); d['x']=d.ax.fillna(False).astype(bool)|d.dx.fillna(False).astype(bool)
# whole and partial cancellation
r=d.groupby(['ln','ride']).agg(n=('x','size'),x=('x','sum')).reset_index(); print('rides: share fully cancelled, partly cancelled',r.assign(full=r.x==r.n,part=(r.x>0)&(r.x<r.n)).groupby('ln')[['full','part']].mean().round(4).to_dict('index'))
g=d[~d.x].copy(); g['pst']=g.groupby('ride').st.shift(); g['pdd']=g.groupby('ride').dd.shift(); g['pnum']=g.groupby('ride').num.shift(); g['first']=g.pst.isna()
g['run']=np.where(g.num==g.pnum+1,g.ad-g.pdd,np.nan); g['dwell']=np.where(g.ad.notna()&g.dd.notna(),g.dd-g.ad,np.nan)
# minute correction: source is about one minute late compared with official measurement
print('punctual official limit 3:59 (d<=4) and 5:59 (d<=6):',{l:(round(100*(q.ad.dropna()<=4).mean(),1),round(100*(q.ad.dropna()<=6).mean(),1),len(q)) for l,q in g.groupby('ln')})
for l,q in g.groupby('ln'):
    o=q[q['first']&(q.num==1)].dd.dropna(); ori=o.clip(lower=0).sum(); run=q.run.dropna(); dw=q.dwell.dropna()
    p=dict(start=ori,run=run.clip(lower=0).sum(),dwell=dw.clip(lower=0).sum()); T=sum(p.values()); rec=-(run.clip(upper=0).sum()+dw.clip(upper=0).sum())
    print(l,'minutes gained: ',{k:f'{v:.0f} ({100*v/T:.0f}%)' for k,v in p.items()},'recovered',round(rec),'| first departure >=3 late',round(100*(o>=3).mean(),1),'% n',len(o))
    k=q[q.run.notna()].groupby(['pst','st']).run.agg(n='size',mean='mean',plus=lambda x:x.clip(lower=0).mean(),big=lambda x:(x>=3).mean()).query('n>=300').sort_values('mean',ascending=False)
    print(k.head(6).round(2).to_string()); print(' dwell',q[q.dwell.notna()].groupby('st').dwell.agg(['size','mean']).query('size>=300').sort_values('mean',ascending=False).head(4).round(2).to_dict('index'))
# what if: start on time. Observed trains with punctual start against late start, same line, hour and month; and simple replay
q=g[g.num.notna()].copy(); st=q[(q['first'])&(q.num==1)].set_index('ride').dd; q['start']=q.ride.map(st)
e=q[q.start.notna()&q.ad.notna()].copy(); e['cut']=e.start.clip(lower=0)
def replay(z):      # take away the starting delay; recovery that no longer has anything to recover is not used twice
    out=[]; cur=0.
    for run,dw in zip(z.run.fillna(0),z.dwell.fillna(0)):
        cur=max(cur+run,min(cur,0)); out.append(cur); cur=max(cur+dw,0)
    return pd.Series(out,index=z.index)
e['sim']=e.groupby('ride',group_keys=False).apply(replay,include_groups=False)
for l,z in e.groupby('ln'):
    late=z[z.start>=3]; ok=z[z.start<3]
    print(l,'now',round(100*(z.ad<=4).mean(),1),'replay with all starts on time',round(100*(z.sim<=4).mean(),1),'| observed: started <3 late',round(100*(ok.ad<=4).mean(),1),'started >=3 late',round(100*(late.ad<=4).mean(),1),'n rides late',late.ride.nunique(),'of',z.ride.nunique())
# month and uncertainty (days as units)
a=g[g.ad.notna()].assign(day=lambda x:x.ap.dt.date,m=lambda x:x.ap.dt.month,ok=lambda x:x.ad<=4)
rng=np.random.default_rng(1)
for l,z in a.groupby('ln'):
    t=[]
    for m,y in z.groupby('m'):
        dd=y.groupby('day').ok.agg(['sum','size']).to_numpy(); b=[(lambda i:dd[i,0].sum()/dd[i,1].sum())(rng.integers(0,len(dd),len(dd))) for _ in range(300)]
        t.append(f"{m}:{100*y.ok.mean():.0f}±{100*1.96*np.std(b):.0f}")
    print(l,'by month',' '.join(t)); print('  by hour',{int(h):round(100*v) for h,v in z.groupby(z.ap.dt.hour).ok.mean().items() if 5<=h<=22})
con.execute('create table ids as select distinct ride from s'); rides=set(d.ride)
# reasons by place, sampled days
files=HfApi().list_repo_files(R,repo_type='dataset'); days=['2026-02-10','2026-05-12','2026-09-09','2026-10-14']
why={}
for day in days:
    y,m,dd_=day.split('-')
    for x in [z for z in files if z.startswith(f'raw_data/year={y}/month={int(m)}/day={int(dd_)}/')]:
        p=hf_hub_download(R,x,repo_type='dataset',local_dir='raw')
        for (xml,) in con.execute(f"select response_data from read_parquet('{p}') where api_name like '%chg%' and (response_data like '%RE8%' or response_data like '%RE10%' or response_data like '%l=\"8\"%') order by timestamp").fetchall():
            for sid,b in re.findall(r'<s id="([^"]+)"[^>]*?>(.*?)</s>',xml or '',re.S):
                if sid.rsplit('-',1)[0] in rides:
                    c=re.findall(r'<m [^>]*t="d"[^>]*c="(\d+)"',b)
                    if c: why.setdefault(sid,collections.Counter()).update(set(c))
z=g.assign(day=g.ap.dt.strftime('%Y-%m-%d'),sid=g.ride+'-'+g.num.astype('Int64').astype(str)); z=z[z.day.isin(days)&z.ad.notna()]; z['why']=z.sid.map(lambda i:why.get(i,{}) and why[i].most_common(1)[0][0])
print('late (d>=5) stops on sample days with reason',round(100*z[z.ad>=5].why.map(bool).mean(),1),'of',len(z[z.ad>=5])); print(collections.Counter(w for w in z[z.ad>=5].why if w).most_common(20)); print('number of different reasons per stop',collections.Counter(len(v) for v in why.values()).most_common(6))
