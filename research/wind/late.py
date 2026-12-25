import json,re,os,sys,urllib.request as U,numpy as np,datetime as D,math
from zoneinfo import ZoneInfo
from concurrent.futures import ThreadPoolExecutor as T
import eccodes as E
from days import A,B
k,of=int(sys.argv[1]),int(sys.argv[2]); os.makedirs("late",exist_ok=True)
S=[(p["sid"],f["geometry"]["coordinates"][1],f["geometry"]["coordinates"][0],p["tzname"]) for f in json.load(open("net.json"))["features"] for p in[f["properties"]] if p["country"]=="US" and "HAS1MIN" in p["attributes"]]
S=[s for s in S if 24<s[1]<49.5 and -125<s[2]<-66]; ID={s[0]:i for i,s in enumerate(S)}
def get(u,r=None):
    for i in range(4):
        try: return U.urlopen(U.Request(u,headers={"Range":f"bytes={r}"} if r else {}),timeout=90).read()
        except Exception as e: err=e
    raise err
IX=None
def hrrr(day,h,run):
    global IX
    base=f"https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{day:%Y%m%d}/conus/hrrr.t{run:02}z.wrfsfcf{h:02}.grib2"
    L=get(base+".idx").decode().split("\n"); i=next(i for i,l in enumerate(L) if ":GUST:surface:" in l)
    g=E.codes_new_from_message(get(base,f"{L[i].split(':')[1]}-{int(L[i+1].split(':')[1])-1}")); v=E.codes_get_values(g)
    if IX is None:
        la,lo=E.codes_get_array(g,"latitudes"),(E.codes_get_array(g,"longitudes")+180)%360-180
        IX=[int(np.argmin((la-y)**2+((lo-x)*math.cos(math.radians(y)))**2)) for _,y,x,_ in S]
    E.codes_release(g); return v[IX]*2.23694
for day in(A+B)[k::of]:
  for run in(18,0):
    f=f"late/{day}-{run:02}.json"; u=day if run else day+D.timedelta(days=1)
    if os.path.exists(f): continue
    try:
        txt=get(f"https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.{u:%Y%m%d}/{run:02}/text/blend_nbhtx.t{run:02}z").decode("latin1")
        N={}
        for m in re.finditer(r"^ K(\w{3})\s+NBM(?: V\S+)?\s+NBH GUIDANCE[^\n]*\n((?: [^\n]*\n)+?)(?=\s*\n| \w+\s+NBM|\Z)",txt,re.M):
            if m[1] not in ID: continue
            q={}
            for l in m[2].split("\n"):
                key=l[1:4]
                if key in("GST","T01"): q[key]=[int(l[5+3*i:8+3*i] or -99) if l[5+3*i:8+3*i].strip() else -99 for i in range(14)]
            if "GST" in q: N[m[1]]=q
        hrrr(u,2,run)
        with T(6) as p: H=np.array(list(p.map(lambda h:hrrr(u,h,run),range(2,15))))
        rows=[]
        for i,(sid,y,x,tz) in enumerate(S):
            if sid not in N: continue
            # Hours that end 2 to 14 hours after the run.
            g=[v*1.15078 for v in N[sid]["GST"][1:14]]; b=[float(v) for v in H[:,i]]
            if max(max(g),max(b))>=38: rows.append([sid,[round(v,1) for v in g],[round(v,1) for v in b],N[sid].get("T01",[0]*14)[1:14]])
        json.dump(rows,open(f,"w")); print(day,run,len(N),len(rows),flush=True)
    except Exception as e: print("LEFT OUT",day,run,repr(e)[:150],flush=True)
print("DONE")
