"""Reads eye.json (which scan is in which NOAA map), rec/noaa.jsonl (when the picture server had it) and rec/ours.jsonl (when our process had the piece). Age of what a person sees = now minus the moment the beam passed."""
import json,datetime as dt,numpy as np
D=json.load(open("eye.json")); a,b=D["window"]; iso=lambda s:dt.datetime.fromisoformat(s.replace("Z","+00:00")).timestamp(); HALF=11       # the beam passes a place 11 s after the scan began, on average (measured: 16 to 31 s a round)
pic={}
for l in open("rec/noaa.jsonl"):
    r=json.loads(l)
    if r["k"]=="new" and not r["first"]: t=iso(r["time"]); pic[t]=min(pic.get(t,9e18),r["seen"]-5)      # asked every 10 s: 5 s off on average
ours={}
for l in open("rec/ours2.jsonl"):
    r=json.loads(l)
    if r[0] in("list","fail"): continue
    s,f=r[0].split("/"); t=int(f.split("-")[0])/1000; ours.setdefault(s,{}); ours[s][t]=min(ours[s].get(t,9e18),r[1])
P="MergedBaseReflectivityQC_00.50"; Hs="SeamlessHSR_00.00"; T=np.arange(a+900,b-60,15.); out={}; per={}
fb=[m-f for f,m,k in D["files"][P]]; print("NOAA base: map time to bucket, s 10/50/90: %.0f %.0f %.0f"%tuple(np.percentile(fb,[10,50,90])),"; map time to picture server: %.0f %.0f %.0f (%d maps)"%(*np.percentile([v-k for k,v in pic.items() if v-k<900],[10,50,90]),len(pic)))
def newest(L):   # L: (beam time, there from)
    L=np.array(sorted(L,key=lambda x:x[1])); best=np.maximum.accumulate(L[:,0]); i=np.searchsorted(L[:,1],T,"right")-1; return np.where(i>=0,T-best[np.clip(i,0,None)],np.nan)
def last(L):     # what the newest MAP shows, also if that map went back to an older scan
    L=np.array(sorted(L,key=lambda x:x[1])); i=np.searchsorted(L[:,1],T,"right")-1; return np.where(i>=0,T-L[np.clip(i,0,None),0],np.nan)
for s in D["maps"][P]:
    M=[x for x in D["maps"][P][s] if x[4]>=.003]; h=[x for x in D["maps"].get(Hs,{}).get(s,[]) if x[4]>=.003]
    if len(M)<15 or s[1:] not in ours: continue
    o=[(t+HALF,m) for t,m in ours[s[1:]].items()]; v={"files in the store: ours":newest([(t+HALF,m) for t,m in D["scans"][s]]),"files in the store: NOAA base":last([(x[2]+HALF,x[1]) for x in M]),"NOAA lowest beam":last([(x[2]+HALF,x[1]) for x in h]) if len(h)>=15 else np.full(len(T),np.nan),
       "ready to show: ours (our process)":newest(o),"ready to show: NOAA base (picture server)":last([(x[2]+HALF,pic.get(x[0],x[1]+18)) for x in M])}
    for k,x in v.items(): out.setdefault(k,[]).append(x)
    per[s]={k:round(float(np.nanmean(x))/60,1) for k,x in v.items()}
print(len(per),"radars with rain,",round((T[-1]-T[0])/60),"minutes, UTC",dt.datetime.fromtimestamp(T[0],dt.timezone.utc).strftime("%H:%M"),"to",dt.datetime.fromtimestamp(T[-1],dt.timezone.utc).strftime("%H:%M")); ok=np.all([np.isfinite(np.array(v)) for k,v in out.items() if k!="NOAA lowest beam"],0)
for k,v in out.items(): x=np.array(v); x=x[ok&np.isfinite(x)]/60; print(f"{k:45s} age min 10/50/90%: {np.percentile(x,10):.1f} / {np.percentile(x,50):.1f} / {np.percentile(x,90):.1f}, average {x.mean():.1f}")
A=np.array(out["ready to show: ours (our process)"]); B=np.array(out["ready to show: NOAA base (picture server)"]); d=(B-A)[ok]/60; m=np.array([np.nanmean((B-A)[i][ok[i]]) for i in range(len(A))])/60; r=np.random.default_rng(1); q=[np.mean(r.choice(m,len(m))) for _ in range(2000)]
print("ours fresher by %.1f min on average (95%% range over radars %.1f to %.1f); ours has the newer scan %.0f%% of the time, the same %.0f%%, NOAA the newer %.0f%%"%(m.mean(),*np.percentile(q,[2.5,97.5]),100*(d>.2).mean(),100*(abs(d)<=.2).mean(),100*(d<-.2).mean())); print(json.dumps(per))
