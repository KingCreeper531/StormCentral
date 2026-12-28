import sys; sys.path.insert(0,'/home/user/moves/tools/tornado-moves')
import measure as M,numpy as np,pandas as pd,glob,os
from multiprocessing import Pool
def f(p):
    L=pd.read_parquet(p); e=M.storms.link(M.chains.eligible(L,3)).sort_values('t',kind='stable'); R=[]
    for s,g in e.groupby('storm'):
        # as known: same radar as the last cell
        t,la,lo,u,v,rad,i=(g[c].to_numpy() for c in('t','lat','lon','u','v','radar','STORM_ID')); t=t.astype(float); u=u*1000;v=v*1000
        for j in range(3,len(t)):
            k=np.flatnonzero(rad[:j+1]==rad[j]); V=M.fitted(t[k],la[k],lo[k],t[j],0,1801)
            if V is None: continue
            w=k[t[j]-t[k]<1801]
            fut=np.flatnonzero((rad==rad[j])&(t-t[j]>=600)&(t-t[j]<=1300))
            fu=(np.nan,)*2
            if len(fut): q=fut[0]; x,y=M.km_to(la[q],lo[q],la[j],lo[j]); fu=(x/(t[q]-t[j])*1000,y/(t[q]-t[j])*1000)
            x,y=M.km_to(la[w],lo[w],la[j],lo[j]); a=t[w]-t[w].mean()
            res=np.sqrt(np.mean((x-x.mean()-V[0]*a/1000)**2+(y-y.mean()-V[1]*a/1000)**2))
            R.append((*V,u[j],v[j],*fu,res,len(set(i[w])),i[j]!=i[k[-2]],np.hypot(u[j]-u[k[-2]],v[j]-v[k[-2]])))
    return R
fs=sorted(glob.glob('work/lists/*.parquet')); fs=fs[::3]
if __name__=='__main__':
    with Pool(3) as p: r=pd.DataFrame(sum(p.map(f,fs),[]),columns='fe fn Le Ln ue un res ids newid jump'.split())
    print(len(fs),'days',len(r)); r['d']=np.hypot(r.fe-r.Le,r.fn-r.Ln); 
    r['ef']=np.hypot(r.fe-r.ue,r.fn-r.un); r['el']=np.hypot(r.Le-r.ue,r.Ln-r.un); r['em']=np.hypot((r.Le+r.fe)/2-r.ue,(r.Ln+r.fn)/2-r.un)
    print('rows whose window has more than one cell number',(r.ids>1).mean().round(3)); print(r.groupby('newid')[['d','jump','res','ef','el','em']].median().round(2)); print(r.groupby(r.ids.clip(upper=4))[['d','jump','res','ef','el','em']].median().round(2)); print(r.groupby(pd.cut(r.res,[0,1,1.5,2,3,4,6,20]))[['d','ef','el','em']].agg('median').round(2).assign(n=r.groupby(pd.cut(r.res,[0,1,1.5,2,3,4,6,20])).size()))
    print(np.hypot(r.fe,r.fn).describe().round(1).to_dict())
