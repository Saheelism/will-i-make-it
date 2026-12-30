"""One-off check: does the source hold delay reasons and operators? Prints counts only."""
import collections, json, re
import duckdb
from huggingface_hub import HfApi, hf_hub_download
R='piebro/deutsche-bahn-data'; api=HfApi()
files=api.list_repo_files(R,repo_type='dataset')
c=collections.Counter(f.split('/')[0] for f in files); print(c)
raw=[f for f in files if not f.startswith('monthly_')]; print(raw[:5], raw[-12:])
tree=list(api.list_repo_tree(R,repo_type='dataset',recursive=True))
size={t.path:getattr(t,'size',0) for t in tree}
for k in c: print(k, round(sum(v for p,v in size.items() if p.startswith(k+'/') or p==k)/1e9,2),'GB')
day=[f for f in raw if re.search(r'2026.*11.*1[0-2]',f) and f.endswith('.parquet')]; print(len(day),day[:30])
got=[]
for f in day[:6]:
    if size.get(f,0)<1.5e9: got.append(hf_hub_download(R,f,repo_type='dataset',local_dir='raw')); print(f,size[f]/1e6)
con=duckdb.connect()
if got:
    print(con.sql(f"describe select * from read_parquet({got!r},union_by_name=true)"))
    print(con.sql(f"select api_name,count(*),sum(length(response_data)) from read_parquet({got!r},union_by_name=true) group by 1"))
    types,codes,ex=collections.Counter(),collections.Counter(),[]
    cur=con.execute(f"select response_data from read_parquet({got!r},union_by_name=true) where api_name like '%chg%'")
    stops=with_d=0
    while rows:=cur.fetchmany(200):
        for (x,) in rows:
            for s in re.findall(r'<s [^>]*?>.*?</s>',x or '',re.S):
                stops+=1; ms=re.findall(r'<m ([^>]*)',s); hit=False
                for m in ms:
                    a=dict(re.findall(r'(\w+)="([^"]*)"',m)); types[a.get('t')]+=1
                    if 'c' in a: codes[a.get('t'),a['c']]+=1; hit=hit or a.get('t')=='d'
                    if len(ex)<12: ex.append(m[:250])
                with_d+=hit
    print('stops seen',stops,'with a delay reason',with_d); print(types); print(codes.most_common(60)); print('\n'.join(ex))
