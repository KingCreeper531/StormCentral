import pandas as pd,numpy as np,glob,sys
C="day region s hour j says dn m kind wait".split()
def load(g): return pd.concat([pd.read_csv(f,names=C) for f in glob.glob("out/"+g)])
def rng(d,num,by,n=2000):
    g=pd.DataFrame(dict(k=d[by].astype(str).agg("|".join,axis=1) if isinstance(by,list) else d[by],a=num)).groupby("k").a.agg(["sum","size"]).values
    r=np.random.default_rng(1);i=r.integers(0,len(g),(n,len(g)));x=g[i].sum(1);q=np.percentile(100*x[:,0]/np.maximum(x[:,1],1),[2.5,97.5]);return f"{100*num.mean():5.1f} ({q[0]:.1f}-{q[1]:.1f})"
def show(name,d,by):
    print(f"\n== {name}: {len(d)} asked, {d.groupby(['day','s']).ngroups} stretches, {d.day.nunique()} days")
    print("says        share |  came 5 km        | 10 km             | 16 km")
    for w in ["none","near","close","later","unsure","comes","over"]:
        x=d[d.says==w]
        if len(x)<50: print(w,len(x));continue
        print(f"{w:8s} {100*len(x)/len(d):6.1f} |",*[rng(x,x.m<=k,by)+" |" for k in(5,10,16.1)])
    x=d[d.says=="none"]
    print("none, by which came (10 km): ",{k:rng(x,x.kind==i,by) for i,k in{1:"listed strong",2:"listed weak",3:"renamed",4:"new"}.items()})
    for a,b in((0,24),(24,50),(50,80),(80,120),(120,400),(400,1000)):
        y=x[(x.dn>=a)&(x.dn<b)]
        if len(y)>200: print(f"  nearest strong {a}-{b} km: n {len(y)}  10 km {rng(y,y.m<=10,by)}  listed strong {rng(y,y.kind==1,by)}")
    y=x[x.kind==1]; print("  wait min, listed strong:",y.wait.describe()[["25%","50%","75%"]].tolist(),"all",x[x.kind<9].wait.describe()[["25%","50%","75%"]].tolist())
    print("  stretches with a none that failed:",round(100*x.groupby(['day','s']).m.min().le(10).mean(),1),"of 100 stretches with a none")
