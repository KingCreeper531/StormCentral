"""Together: when did NOAA's map stand still, when the radar files, when both?"""
import json,numpy as np,datetime as dt
f=lambda t:dt.datetime.fromtimestamp(t,dt.timezone.utc).strftime("%b %d %H:%M"); M=json.load(open("outage_mrms.json")); L=json.load(open("outage_l3_90.json"))
t0=M["base"][0][0]+7200; t1=min(M["base"][-1][0],max(t for v in L.values() for t,m in v)); g=np.arange(t0,t1,30)
def age(v):
    v=np.array(v); k=np.argsort(v[:,1]); best=np.maximum.accumulate(v[k,0]); return g-best[np.clip(np.searchsorted(v[k,1],g,"right")-1,0,None)]
A={p:age(M[p]) for p in M}; R=np.array([age(v) for v in L.values()]); share=(R>720).mean(0); newest=R.min(0)
# whole feed quiet: no file of any of the 20 radars came for 5 minutes (normally one every 15 s)
put=np.sort([m for v in L.values() for t,m in v]); gap=np.diff(put); quiet=np.zeros(len(g),bool)
for i in np.flatnonzero(gap>300): quiet|=(g>put[i]+300)&(g<put[i+1])
def spells(b):
    e=np.flatnonzero(np.diff(np.r_[0,b.astype(int),0])); return [(f(g[a]),round((b_-a)/2)) for a,b_ in zip(e[::2],e[1::2])]
d=(t1-t0)/86400; print("days %.1f"%d)
for n,b in dict(noaa_base_over_5=A["base"]>300,noaa_base_over_10=A["base"]>600,noaa_hsr_over_10=A["hsr"]>600,radar_files_quiet_5min=quiet,half_the_radars_over_12=share>.5).items():
    s=spells(b); print(f"{n}: {len(s)} times, {b.sum()/2:.0f} min in all = {100*b.mean():.3f}% of the time, longest {max([x[1] for x in s] or [0])} min",s if len(s)<25 else "")
b=A["base"]>600; o=(share>.5)|quiet; print("both at the same time: %.0f min"%((b&o).sum()/2)); print("NOAA's map stood still, radars that were fresh then (share, median):",round(float(np.median(1-share[b])),2),"; the other way, NOAA's map fresh:",round(100*float((~b)[o].mean()),1),"%")
print("files a radar should have had / age of a radar's newest scan 50/90%% min: %.1f %.1f"%tuple(np.percentile(R,[50,90])/60))
v=np.array(M["base"]); e=np.arange(v[0,0],v[-1,0],120); print("maps expected",len(e),"there",len(v),"missing %.0f = %.2f%%"%(len(e)+1-len(v),100*(1-len(v)/(len(e)+1))))
