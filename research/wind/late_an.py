# The rest of the day: from the 18 UTC run for the afternoon, from the 00 UTC run for the evening and the night to 6 AM.
import json,glob,csv,os,collections as C,datetime as D
from zoneinfo import ZoneInfo
from days import A
from an import AL,P,ci,dt
U=D.timezone.utc; H=D.timedelta(hours=1); SA={str(d) for d in A}
OBS={}
for f in glob.glob("obs/*.csv"):
    o=OBS[f[4:14]]=C.defaultdict(list)
    for r in csv.DictReader(open(f)):
        num=lambda k:float(r[k])*1.15078 if r[k] else 0
        t=D.datetime.strptime(r["valid"],"%Y-%m-%d %H:%M").replace(tzinfo=U); o[r["station"]].append((t,max(num("sknt"),num("gust")),1))
        if r["peak_wind_gust"] and r["peak_wind_time"]: o[r["station"]].append((D.datetime.strptime(r["peak_wind_time"][:16],"%Y-%m-%d %H:%M").replace(tzinfo=U),num("peak_wind_gust"),0))
R=[]; lost=0
for f in sorted(glob.glob("late/*.json")):
    d,run=f[5:15],int(f[-7:-5])
    if d not in OBS: continue
    day=D.date.fromisoformat(d); base=D.datetime(day.year,day.month,day.day,18,tzinfo=U)+(6*H if run==0 else 0*H); now=base+1.5*H
    M={r[0]:.7*r[2]+.3*r[3] for r in json.load(open(f"f/{d}.json"))}
    for sid,g,b,th in json.load(open(f)):
        z=ZoneInfo(P[sid]["tzname"]); loc=now.astimezone(z); mid=D.datetime.combine(day+D.timedelta(days=1),D.time(0),z)
        if loc.date()!=day or (run==18)!=(loc.hour<18): continue
        ends=[base+(k+2)*H for k in range(13)]; mix=[.7*x+.3*y for x,y in zip(g,b)]
        td=[k for k in range(13) if now<ends[k]<=mid]; win=td if run else [k for k in range(13) if now<ends[k]<=mid+6*H]
        if not td: continue
        v=list(mix); top=max(td,key=lambda k:mix[k])
        if mix[top]>=M.get(sid,0)-1:  # the day's strongest is still to come: its hours are raised to the day's figure
            own=max(b[k] for k in td); fig=max(.802*max(g[k] for k in td)+.462*own-2.506,mix[top],own if own>=40 else 0)
            w=lambda k:min(1,(ends[k]-now)/(3*H))
            for k in td: v[k]=fig if k==top and w(k)==1 else min(fig,mix[k]+(fig-mix[top])*max(0,1-abs(k-top)/3)*w(k))
        for name,W in(("rest",win),)+((("to midnight",td),) if run==0 else ()):
            m=max(v[k] for k in W)
            if m<49.5 or max(th[k] for k in W)>=20: continue
            e=ends[max(W)]; q=[x for x in OBS[d].get(sid,[]) if now<x[0]<=e]
            if sum(n for *_,n in q)<.6*len(W): lost+=1; continue
            u=P[sid].get("ugc_zone")
            if any(dt(i)<e.replace(tzinfo=None) and dt(x)>now.replace(tzinfo=None) for i,x,_ in AL.get(u,[])): continue
            R.append(dict(s="A" if d in SA else "B",d=d,sid=sid,run=run,win=name,f=round(m),h=loc.hour,o=max(x[1] for x in q),left=len(W)))
if __name__=="__main__":
    print("days measured",len(OBS),"lost",lost)
    for run,win,nm in((18,"rest","afternoon (18 UTC run), to midnight"),(0,"to midnight","evening (00 UTC run), to midnight"),(0,"rest","evening (00 UTC run), to 6 AM")):
        for lo,hi in((50,60),(60,999)):
            for s in("A","B","AB"):
                q=[r for r in R if r["run"]==run and r["win"]==win and lo<=r["f"]<hi and r["s"] in s]
                print(nm,f"{lo}+",s,"n",len(q),"days",len({r["d"] for r in q}),*[f">={t} {ci(q,lambda r:r['o']>=t-.6)}" for t in(35,40,45,46,50)])
    print("afternoon by local hour",{h:ci([r for r in R if r["run"]==18 and r["h"]==h and r["f"]<60],lambda r:r["o"]>=39.4) for h in range(12,18)})
    print("evening by hour",{h:ci([r for r in R if r["run"]==0 and r["win"]=="rest" and r["h"]==h and r["f"]<60],lambda r:r["o"]>=39.4) for h in range(18,24)})
