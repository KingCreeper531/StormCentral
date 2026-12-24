import sys; X=sys.argv[1]
exec(open("lagread3.py").read().split('def row(m,label)')[0])
import speed
u=d.drop_duplicates(["day","radar","id","t"]); rows=[]
for day,g0 in u.groupby("day"):
    a=pd.concat([pd.read_csv(f,na_values=["None"],on_bad_lines="skip") for f in glob.glob(f"raw/{day}-*.csv") if os.path.getsize(f)>200]); a["t"]=pd.to_datetime(a.VALID.astype(str),format="%Y%m%d%H%M"); a=a.drop_duplicates(["NEXRAD","STORM_ID","t"])
    T={k:v.sort_values("t") for k,v in a[a.NEXRAD.isin(g0.radar.unique())].groupby(["NEXRAD","STORM_ID"])}
    for r in g0.itertuples():
        g=T[(r.radar,r.id)]; me=g[g.t==r.t].iloc[0]; h=np.radians((me.DRCT+180)%360); v=me.SKNT*1.852/60; prev=(r.t,me.LAT,me.LON)
        for q in g[g.t>r.t].itertuples():
            dt=(q.t-prev[0]).total_seconds()/60
            if dt>20: break
            jump=np.hypot((q.LAT-prev[1])*111.195,(q.LON-prev[2])*111.195*np.cos(np.radians(q.LAT)))
            if jump>max(12,dt*2.6): break
            prev=(q.t,q.LAT,q.LON); m=(q.t-r.t).total_seconds()/60
            if m>32: break
            x=(q.LON-me.LON)*111.195*np.cos(np.radians(me.LAT)); y=(q.LAT-me.LAT)*111.195; al=x*np.sin(h)+y*np.cos(h)-v*m; rows.append((r.radar+day,m,al,al/v,v))
e=pd.DataFrame(rows,columns=["g","m","km","min","v"])
print("same storms, later on the list, ahead (+) of where place and motion put them")
for a,b in((2,7),(7,12),(12,17),(17,22),(22,31)):
    k=e[(e.m>a)&(e.m<=b)]; h=np.histogram(k.km,np.arange(-30,31,2)); sm=np.convolve(h[0],np.ones(3)/3,"same"); print(f"{a}..{b} n {len(k)} median {k.km.median():+.1f} km {k['min'].median():+.1f} min | mean km {k.km.mean():+.1f} | densest near {h[1][sm.argmax()]+1:+.0f} km | speed-weighted {k.km.median()/k.v.mean():+.1f} min | within 5 km {(k.km.abs()<5).mean():.2f}")
for lo,hi in((10,20),(20,30),(30,45),(45,90)):
    k=e[(e.m>17)&(e.m<=31)&(e.v.between(lo*1.852/60,hi*1.852/60))]; print(f"{lo}-{hi} kt, 17..31 min: median {k.km.median():+.1f} km {k['min'].median():+.1f} min, n {len(k)}")
