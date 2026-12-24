import pandas as pd,numpy as np
d=pd.read_pickle('dat/meta.pkl');d=d[~d.others&~d.casualty_words&d.lat.notna()&d.lon.notna()].reset_index(drop=True);day=d.stormdate/86400000
P=pd.read_json('events.json');P=P[P.ef>=0];rows=[]
for r in P.itertuples():
    a=np.array(r.path);t=a[0,0]/86400;m=d[(day>t-1.6)&(day<t+1.1)&(abs(d.lat-a[:,1].mean())<1.5)&(abs(d.lon-a[:,2].mean())<1.8)]
    if not len(m):continue
    kx=111.2*np.cos(np.radians(a[0,1]));best=np.full(len(m),1e9)
    for u,v in zip(a[:-1],a[1:]):
        ax,ay=(u[2]-m.lon.values)*kx,(u[1]-m.lat.values)*111.2;bx,by=(v[2]-u[2])*kx,(v[1]-u[1])*111.2;L=bx*bx+by*by
        s=np.clip(-(ax*bx+ay*by)/L,0,1) if L>0 else 0;best=np.minimum(best,np.hypot(ax+s*bx,ay+s*by))
    for o,k in zip(m.objectid.values[best<2],best[best<2]):rows.append((r.id,o,k))
m=pd.DataFrame(rows,columns=['id','objectid','km']).sort_values('km').drop_duplicates('objectid').merge(d[['objectid','efscale','damage_txt']],on='objectid').merge(P[['id','ef','fit','day','w']],on='id')
# points rated above the official tornado rating belong to another tornado
bad=m.efscale.str[2].astype(int)>m.ef;print('above the official rating',bad.mean());m.to_pickle('dat/match.pkl')
print(m.groupby(['fit','ef']).id.nunique().unstack(),m.groupby('id').size().describe())
