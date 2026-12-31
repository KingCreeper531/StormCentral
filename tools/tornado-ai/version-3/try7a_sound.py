import os,sys; sys.path.insert(0,'/home/user/StormCentral/tools/tornado-ai/version-3'); sys.argv=['x']
import numpy as np,pandas as pd,try7a as Q,try6_brake as B6,nets as N,rows as R
base=N.other("base_a","tornado-ahead","base.py"); P=N.other("pairs_a","tornado-ahead","pairs.py"); base.J=B6.S.J; P.NEAR=.2
s=pd.read_parquet('said308.parquet').merge(pd.read_parquet('d308/nets.parquet'),on=['day','row'])
out=[]; tor=B6.truth(os.environ['WORK'],None)
for d,g in s.groupby('day'):
    b=B6.S.J.prepare.run.begins(d); w=pd.read_parquet(f'd308/second/second/{d}.parquet').set_index('row').second
    q=B6.S.J.at_tornado(pd.read_parquet(f'd308/rows/{d}.parquet',columns=['storm','t','lat','lon','east','north'])).iloc[g.row].reset_index(drop=True)
    q=q.assign(t=q.t+R.CALC_S,day=d,without=w.reindex(g.row).to_numpy(),T=g[['T1','T2','T3']].mean(axis=1).to_numpy(),A=g.A.to_numpy(),W=g.W.to_numpy())
    q=q[(q.without>=.09841)&(q.t>=b)&(q.t<b+86400)].reset_index(drop=True)
    if len(q): out.append(base.label((q,[x for x in tor if x['t1']>b-7200 and x['t0']<b+93600])))
q=pd.concat(out,ignore_index=True); q=q[(q.y>=0)&q[['T','A','W']].notna().all(axis=1)].reset_index(drop=True); y=(q.y==1).to_numpy()
key=np.where(y,q.who.astype(str),q.day+'/'+q.storm.astype(str)+'/'+(q.t//1800).astype(int).astype(str)); wt=1/pd.Series(key).groupby(key).transform('size').to_numpy()
bl=((pd.to_datetime(q.day)-pd.Timestamp(min(B6.DAYS))).dt.days//5).to_numpy(); o=np.log(q.without/(1-q.without)).to_numpy(); D=P.drawn(bl.max()+1)
own,own_=P.counted(P.wins(o,o,y,wt,bl),D); print('radar-only list alone on the 308 days:',y.sum(),'rows with a tornado to come,',q.who[y].nunique(),'tornadoes; own share',round(own,1))
for c in 'TAW':
    v,v_=P.counted(P.wins(o,q[c].to_numpy(float),y,wt,bl),D); print(c,f'{v-own:+.1f}  90%',np.percentile(v_-own_,[5,95]).round(1))
