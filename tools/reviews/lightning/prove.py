"""
Tries to prove tools/storm-lightning's try 4 wrong, on a sample of OPEN days (tables of the author's look.py, the author's settings).
  python prove.py <tools> <tables>
1 again: the same recipe. 2 far: nothing learned within 14 days instead of 3. 3 shuffled: learned on the answers of another day.
4 wrong day: right model, judged on another day's answers. 5 the ground matched for each day, and for each moment, not only in total.
6 NOAA's chance moved with the storm (highest within 10 km of where the air was 0, 10, 20 and 30 minutes upstream), nothing learned.
"""
import sys,glob,os; T=sys.argv[1]; sys.path[:0]=[T+"/storm-lightning",T+"/storm-hail-wind"]
import numpy as np,pandas as pd,lightgbm as lgb,datetime as dt
import grids_at as G, count as C, learn as Q
tab=sys.argv[2]; days=sorted(os.path.basename(f)[:10] for f in glob.glob(tab+"/2*.parquet")); days=[d for d in days if len(pd.read_parquet(f"{tab}/{d}.parquet",columns=["_k"]))]
D={}
for d in days:
    q=pd.read_parquet(f"{tab}/{d}.parquet"); D[d]=q
names=[c for c in D[days[-1]].columns if c[0]!="_"]; names=[c for c in names if any(c in D[d] for d in days)]
X={d:np.stack([D[d][c].to_numpy(np.float32) if c in D[d] else np.full(len(D[d]),np.nan,np.float32) for c in names],1) for d in days}
warm=np.array(["04"<=d[5:7]<="09" for d in days]); w=np.where(warm,1.0,1.0)
o=np.array([dt.date.fromisoformat(d).toordinal() for d in days]); W=C.draws(days)*w[:,None]
grid=np.unique(np.r_[np.linspace(.003,.1,60),np.linspace(.1,.95,80)])
def other(d,k=1):
    """Answers of another day of the same half year, by place and time of day."""
    p=[e for e in days if ("04"<=e[5:7]<="09")==("04"<=d[5:7]<="09")]; e=p[(p.index(d)+max(1,len(p)//2)+k)%len(p)]
    q=D[e]; s=set(zip(q._k[q._y30],q._place[q._y30])); return np.fromiter(((a,b) in s for a,b in zip(D[d]._k,D[d]._place)),bool,len(D[d]))
def run(gap=3,shuffle=False,cols=None):
    c=np.arange(len(names)) if cols is None else cols; P={}
    Y={d:other(d) if shuffle else D[d]._y30.to_numpy() for d in days}
    for f in range(5):
        te=[i for i,x in enumerate(o) if x//14%5==f]
        if not te: continue
        tr=[i for i,x in enumerate(o) if min(abs(x-o[te]))>gap]; xs,ys,ws=[],[],[]
        for i in tr:
            y=Y[days[i]]; k=np.flatnonzero(y|(np.random.default_rng(o[i]).random(len(y))<Q.SHARE)); xs.append(X[days[i]][k][:,c]); ys.append(y[k]); ws.append(np.where(y[k],1,1/Q.SHARE))
        b=lgb.train(Q.PARAMS|{"min_child_samples":400},lgb.Dataset(np.concatenate(xs),np.concatenate(ys).astype(np.float32),weight=np.concatenate(ws)),Q.TREES)
        for i in te: P[days[i]]=b.predict(X[days[i]][:,c])
    return P
def judge(name,P,truth=None,g=grid,how="total"):
    n=np.zeros((2,len(g),len(days))); base=np.zeros((2,len(days))); al=np.zeros(len(days)); got=np.zeros(len(days))
    for i,d in enumerate(days):
        q=D[d]; y=q._y30.to_numpy() if truth is None else truth[d]; first=y&~q._before.to_numpy(); s=P[d]; b=q._top.to_numpy()>=50
        al[i]=first.sum()+D[d].attrs["outside"][1]; base[:,i]=b.sum(),(b&first).sum()
        for k,m in enumerate((np.ones(len(q),bool),first)): n[k,:,i]=np.histogram(s[m],np.r_[-1e9,g,1e9])[0][::-1].cumsum()[::-1][1:]
        if how!="total":
            for ix in ([np.arange(len(q))] if how=="day" else [np.flatnonzero(q._k.to_numpy()==k) for k in range(12)]):
                c=int(b[ix].sum())
                if c: got[i]+=first[ix[np.argsort(-s[ix],kind="stable")[:c]]].sum()
    x=C.at_marks(n,w,base[0]@w)[0][1] if how=="total" else got
    r=lambda v:f"{100*(v@w)/(al@w):.1f} [{100*C.between((v@W)/(al@W))[0]:.1f}, {100*C.between((v@W)/(al@W))[1]:.1f}]"
    print(f"{name:58s} seen {r(x)}   NOAA 50% {r(base[1])}   more {r(x-base[1])}   days better {int((x>base[1]).sum())} of {int((al>50).sum())} with 50 or more",flush=True); return x,base,al
if __name__=="__main__":
    print(len(days),"open days",sum(len(D[d]) for d in days),"rows")
    P=run(); judge("1 again, same recipe",P); judge("5a ground matched for each day",P,how="day"); judge("5b ground matched for each moment",P,how="moment")
    judge("2 nothing learned within 14 days",run(14))
    judge("3 learned on another day's answers",run(shuffle=True)); judge("4 right model, another day's answers",P,{d:other(d,2) for d in days})
    M={}
    for d in days:
        q=D[d]; M[d]=np.max([np.nan_to_num(q[f"c_ch{m}_10"].to_numpy(float)) if f"c_ch{m}_10" in q else np.zeros(len(q)) for m in(0,10,20,30)],0)+1e-3*np.nan_to_num(q["c_ch10_m10"].to_numpy(float) if "c_ch10_m10" in q else 0)
    g=np.arange(1,100,.25); judge("6 NOAA's chance moved with the storm, not learned",M,g=g); judge("6 the same, matched for each moment",M,how="moment")
    N={d:D[d]._top.to_numpy(float) for d in days}; judge("NOAA's chance as it is, matched for each moment (check: equal)",N,how="moment")
    # Calibration by day group
    s=np.concatenate([P[d] for d in days]); y=np.concatenate([D[d]._y30.to_numpy() for d in days]); z=np.digitize(s,np.arange(0,1.01,.1))
    print("said to came:",", ".join(f"{100*s[z==k].mean():.0f}>{100*y[z==k].mean():.0f}" for k in range(2,11)))
    late={d:D[d] for d in days}
