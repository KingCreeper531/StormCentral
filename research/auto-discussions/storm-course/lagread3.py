import sys; X=sys.argv[1]; sys.argv=["x",X]
exec(open("lagread.py").read().split('f=(d.m>=-1)')[0])
import glob,os
alive={}
for day in d.day.unique():
    a=pd.concat([pd.read_csv(f,na_values=["None"],on_bad_lines="skip") for f in glob.glob(f"raw/{day}-*.csv") if os.path.getsize(f)>200]); a=a[a.NEXRAD.isin(d.radar[d.day==day].unique())]
    a["t"]=pd.to_datetime(a.VALID.astype(str),format="%Y%m%d%H%M"); 
    for (r,i),g in a.groupby(["NEXRAD","STORM_ID"]):
        t=np.sort(g.t.unique()); brk=np.r_[np.diff(t)>np.timedelta64(20,"m"),True]; ends=t[brk][np.searchsorted(np.flatnonzero(brk),np.arange(len(t)))]
        for x,e in zip(t,ends): alive[(day,r,i,pd.Timestamp(x))]=(e-x)/np.timedelta64(60,"s")
d["life"]=[alive.get((a,b,c,t),0) for a,b,c,t in zip(d.day,d.radar,d.id,d.t)]
def row(m,label):
    m=np.asarray(m); v=d.kmm[m].mean(); g=lambda i: peak(s[i][:,:,3:6].mean((0,2)),D); al=g(np.flatnonzero(m)); by={u:np.flatnonzero(m&(grp==u)) for u in U}; bs=[g(np.concatenate([by[u] for u in rng.choice(U,len(U))])) for _ in range(200)]
    lo,hi=np.percentile(bs,[2.5,97.5]); print(f"{label} | {m.sum()} | {al:+.1f} km | {-al/v:+.1f} min too far on ({-hi/v:+.1f} to {-lo/v:+.1f}) | with the 2 min {-al/v-2:+.1f}")
for a,b in((-1,2),(2,7),(7,12),(12,17),(17,22),(22,31)):
    m=(d.m>a)&(d.m<=b); row(m&(d.life>=d.m),f"{a}..{b} still listed"); 
    if b>7: row(m&(d.life<d.m),f"{a}..{b} no longer    ")
