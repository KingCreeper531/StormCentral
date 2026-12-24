import pandas as pd,numpy as np,json,glob
st=json.load(open('w/sel.json')); C=json.load(open('w/cells.json'))['best_match']
g=pd.read_fwf('w/ghcnd-stations.txt',colspecs=[(0,11),(12,20),(21,30),(31,37),(41,71)],names=['id','lat','lon','el','name'])
g=g[(g.lat>34)&(g.lat<72)&(g.lon>-25)&(g.lon<42)]
def rd(e):
    d=pd.concat([pd.read_parquet(f) for f in glob.glob(f'w/ghcnd/{e}-*.parquet')]); d.columns=[c.upper() for c in d.columns]; d=d[d.ID.isin(set(g.id))]; d=d[d.Q_FLAG.isna()|(d.Q_FLAG=='')]; return d
D={e:rd(e) for e in('PRCP','TMAX','TMIN','SNOW','SNWD')}
for e,d in D.items(): print(e,d.ID.nunique(),d.DATE.min(),d.DATE.max(),d[d.DATE>='20261007'].ID.nunique())
days=pd.date_range('2026-01-01','2026-12-24').strftime('%Y%m%d'); ix={d:i for i,d in enumerate(days)}
O={}
for e,d in D.items():
    cnt=d[d.DATE>='20260601'].groupby('ID').size(); G=g[g.id.isin(cnt[cnt>120].index)]
    A=np.full((len(st),len(days)),np.nan,np.float32); M=['']*len(st); dist=np.full(len(st),np.nan)
    gb={k:x for k,x in d.groupby('ID')}
    for i,s in enumerate(st):
        km=np.hypot((G.lat-s['lat'])*111.2,(G.lon-s['lon'])*111.2*np.cos(np.radians(s['lat']))); q=(km<20)&((G.el-C[i][2]).abs()<150)
        if not q.any(): continue
        j=km[q].idxmin(); x=gb[G.id[j]]; A[i,[ix[t] for t in x.DATE]]=x.DATA_VALUE.values/(10. if e in('PRCP','TMAX','TMIN') else 1.); M[i]=G.id[j]; dist[i]=km[j]
    O[e]=A; O[e+'_id']=np.array(M); print(e,'matched',sum(m!='' for m in M),np.nanmedian(dist),pd.Series([m[:2] for m in M if m]).value_counts().to_dict())
np.savez_compressed('w/ghcnd.npz',days=np.array(days),**O)
