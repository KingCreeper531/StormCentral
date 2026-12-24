"""My own hail score. For each map the size limit is set so that it marks the same area as NOAA's map does at 1 inch (and at 3/4, 1.5 inch); then: share of reports of 1 inch and more within 3 km of a marked place. Whole hours are drawn for the range.
python3 hail_own.py <folder with data/> <set>[,set]"""
import sys,json,gzip,numpy as np
D=sys.argv[1]+"/data/"; C=[c for c in json.load(open(D+"cases.json")) if c["kind"]=="hail" and c["set"] in sys.argv[2].split(",")]; Z=np.load(D+"noaa_cases.npz")
def ours(c):
    a=np.frombuffer(gzip.open(f"{D}sw/{c['id']}.fill1.gz").read(),"<f4").reshape(6,-1)[0]; r=round((c["box"][2]+.2)/.01); w=round((c["box"][3]+.2)/.01); return 2.54*np.sqrt(np.maximum(a.reshape(int(r),int(w)),0))
def noaa(c): return np.maximum(np.nan_to_num(Z[c["id"]+"|MESH_Max_60min"]),0)
def near(f,c,la,lo,km=3.):
    n,w=c["box"][:2]; r=np.arange(f.shape[0]); q=np.arange(f.shape[1]); y=(n+.1-(r+.5)*.01-la)*111.2; x=(w-.1+(q+.5)*.01-lo)*111.2*np.cos(np.radians(la)); m=(y[:,None]**2+x[None]**2)<=km*km; return f[m].max() if m.any() else 0.
R=[]
for c in C:
    try: a,b=ours(c),noaa(c)
    except (FileNotFoundError,KeyError) as e: print("missing",c["id"],e); continue
    h=[x for x in c["hail"] if x[3]>=1]; 
    if not h: continue
    if a.shape!=b.shape: k=min(a.shape[0],b.shape[0]),min(a.shape[1],b.shape[1]); a,b=a[:k[0],:k[1]],b[:k[0],:k[1]]
    R.append((c["id"],a[10:-10,10:-10].ravel(),b[10:-10,10:-10].ravel(),np.array([near(a,c,x[1],x[2]) for x in h]),np.array([near(b,c,x[1],x[2]) for x in h])))
print(len(R),"hours,",sum(len(r[3]) for r in R),"reports of 1 inch and more"); A=np.concatenate([r[1] for r in R]); B=np.concatenate([r[2] for r in R]); ga,gb=np.sort(A)[::-1],np.sort(B)[::-1]; rng=np.random.default_rng(4)
def caught(idx,lim,k): x=np.concatenate([R[i][k] for i in idx]); return 100*(x>=lim).mean()
for name,share in [("where NOAA says 1 inch",(B>=25.4).mean()),("where NOAA says 1.5 inch",(B>=38.1).mean()),("0.3% of the map",.003),("1% of the map",.01),("3% of the map",.03)]:
    n=max(1,int(share*len(B))); la,lb=ga[n-1],gb[n-1]; I=np.arange(len(R)); x,y=caught(I,la,3),caught(I,lb,4); q=[(lambda d:caught(d,la,3)-caught(d,lb,4))(rng.integers(0,len(R),len(R))) for _ in range(2000)]; per=[caught([i],la,3)-caught([i],lb,4) for i in I]; print(f"{name:26s} {100*share:.2f}% marked: ours has {x:.1f}% of the reports, NOAA {y:.1f}%, {x-y:+.1f} ({np.percentile(q,2.5):+.1f} to {np.percentile(q,97.5):+.1f}); better in {sum(p>0 for p in per)}, worse in {sum(p<0 for p in per)} of {len(R)}")
