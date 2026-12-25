import json,re,os,sys,urllib.request as U,numpy as np,datetime as D,math
from zoneinfo import ZoneInfo
from concurrent.futures import ThreadPoolExecutor as T
import eccodes as E
from days import A,B
k,of=int(sys.argv[1]),int(sys.argv[2]); os.makedirs("f",exist_ok=True)
S=[(p["sid"],f["geometry"]["coordinates"][1],f["geometry"]["coordinates"][0],p["tzname"]) for f in json.load(open("net.json"))["features"] for p in[f["properties"]] if p["country"]=="US" and "HAS1MIN" in p["attributes"]]
S=[s for s in S if 24<s[1]<49.5 and -125<s[2]<-66]; ID={s[0]:i for i,s in enumerate(S)}
def get(u,r=None):
    for i in range(4):
        try: return U.urlopen(U.Request(u,headers={"Range":f"bytes={r}"} if r else {}),timeout=90).read()
        except Exception as e: err=e
    raise err
IX=None
def hrrr(day,h):
    global IX
    base=f"https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{day:%Y%m%d}/conus/hrrr.t06z.wrfsfcf{h:02}.grib2"
    L=get(base+".idx").decode().split("\n"); i=next(i for i,l in enumerate(L) if ":GUST:surface:" in l)
    g=E.codes_new_from_message(get(base,f"{L[i].split(':')[1]}-{int(L[i+1].split(':')[1])-1}")); v=E.codes_get_values(g)
    if IX is None:
        la,lo=E.codes_get_array(g,"latitudes"),(E.codes_get_array(g,"longitudes")+180)%360-180
        IX=[int(np.argmin((la-y)**2+((lo-x)*math.cos(math.radians(y)))**2)) for _,y,x,_ in S]
    E.codes_release(g); return v[IX]*2.23694
for day in(A+B)[k::of]:
    f=f"f/{day}.json"
    if os.path.exists(f): continue
    try:
        txt=get(f"https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.{day:%Y%m%d}/06/text/blend_nbhtx.t06z").decode("latin1")
        N={}
        for m in re.finditer(r"^ K(\w{3})\s+NBM(?: V\S+)?\s+NBH GUIDANCE[^\n]*\n((?: [^\n]*\n)+?)(?=\s*\n| \w+\s+NBM|\Z)",txt,re.M):
            if m[1] not in ID: continue
            q={}
            for l in m[2].split("\n"):
                key=l[1:4]
                if key in("GST","GSD","WSP","T01"): q[key]=[int(l[5+3*i:8+3*i] or -99) if l[5+3*i:8+3*i].strip() else -99 for i in range(25)]
            if "GST" in q: N[m[1]]=q
        hrrr(day,1)
        with T(6) as p: H=np.array(list(p.map(lambda h:hrrr(day,h),range(1,26))))
        rows=[]
        for i,(sid,y,x,tz) in enumerate(S):
            if sid not in N: continue
            z=ZoneInfo(tz); hrs=[]
            for h in range(1,26):
                t=D.datetime(day.year,day.month,day.day,6,tzinfo=D.timezone.utc)+D.timedelta(hours=h)
                if (t-D.timedelta(minutes=30)).astimezone(z).date()==day: hrs.append(h-1)
            q=N[sid]; g=[q["GST"][h]*1.15078 for h in hrs]; b=[float(H[h][i]) for h in hrs]; mix=[.7*u+.3*w for u,w in zip(g,b)]
            gm,bm=max(g),max(b); w=.802*gm+.462*bm-2.506; fig=max(w,max(mix),bm if bm>=40 else 0); pk=max(range(len(hrs)),key=lambda j:mix[j])
            rows.append([sid,round(fig,1),round(gm,1),round(bm,1),q["GSD"][hrs[g.index(gm)]] if "GSD" in q else None,max(q.get("T01",[0]*25)[h] for h in hrs),len(hrs),min(g),max(q.get("WSP",[0]*25)[h] for h in hrs),sum(v>=40 for v in mix)])
        json.dump(rows,open(f,"w")); print(day,len(rows),flush=True)
    except Exception as e: print("LEFT OUT",day,repr(e)[:150],flush=True)
print("DONE")
