import sys; X=sys.argv[1]
src=open("lagread3.py").read().split('def row(m,label)')[0]; exec(src)
age={}
# age of the track at each scan
for day in d.day.unique():
    a=pd.concat([pd.read_csv(f,na_values=["None"],on_bad_lines="skip") for f in glob.glob(f"raw/{day}-*.csv") if os.path.getsize(f)>200]); a=a[a.NEXRAD.isin(d.radar[d.day==day].unique())]; a["t"]=pd.to_datetime(a.VALID.astype(str),format="%Y%m%d%H%M")
    P=a.drop_duplicates(["NEXRAD","STORM_ID","t"]).set_index(["NEXRAD","STORM_ID","t"])[["LAT","LON"]]
    for (r,i),g in a.groupby(["NEXRAD","STORM_ID"]):
        t=np.sort(g.t.unique()); st=t[0]; prev=t[0]
        for x in t:
            if x-prev>np.timedelta64(20,"m"): st=x
            age[(day,r,i,pd.Timestamp(x))]=(x-st)/np.timedelta64(60,"s"); prev=x
d["age"]=[age.get((a,b,c,t),0) for a,b,c,t in zip(d.day,d.radar,d.id,d.t)]
prof=s[:,:,3:6].mean(2); side=(s[:,:,0]+s[:,:,8])/2
def row(m,label):
    m=np.asarray(m); v=d.kmm[m].mean(); i=np.flatnonzero(m); out=[]
    for f in (lambda i: prof[i].mean(0), lambda i: prof[i].mean(0)-side[i].mean(0)):
        al=peak(f(i),D); by={u:np.flatnonzero(m&(grp==u)) for u in U}; bs=[peak(f(np.concatenate([by[u] for u in rng.choice(U,len(U))])),D) for _ in range(200)]; lo,hi=np.percentile(bs,[2.5,97.5]); out.append(f"{-al/v:+.1f} ({-hi/v:+.1f} to {-lo/v:+.1f})")
    w=side[i].mean(0); print(f"{label:28s} n {m.sum():6d} | min too far on: plain {out[0]} | without the rain beside it {out[1]} | rain beside: 12 km behind {w[0]:.1f}, there {w[12]:.1f}, 12 ahead {w[24]:.1f} dBZ")
print("right at the scan, by how long the storm was followed before")
for a,b in((-1,0),(0,15),(15,30),(30,60),(60,900)): row((d.m<=2)&(d.age>a)&(d.age<=b),f"followed {a}-{b} min")
print("by lead, storms still listed then")
for a,b in((-1,2),(2,7),(7,12),(12,17),(17,22),(22,31)): row((d.m>a)&(d.m<=b)&(d.life>=d.m),f"{a}..{b}")
