import json,sys,os,random,datetime as D,urllib.request as U,numpy as np,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
from scipy.spatial import cKDTree
m=sys.argv[1]; most=int(sys.argv[2]); C=json.load(open(f"cases-{m}.json"))
pts=sorted({(c["p"],c["lat"],c["lon"]) for c in C}); H=sorted({c["t"]//3600000 for c in C if not c.get("base")}); random.Random(7).shuffle(H); H=H[:most]; print("hours",len(H),"points",len(pts),flush=True)
def get(u,r=None):
    q=U.Request(u,headers={"User-Agent":"weather-page-test",**({"Range":f"bytes={r[0]}-{r[1]}"} if r else {})}); return U.urlopen(q,timeout=60).read()
tree=None
def raw(h):
    d=D.datetime.fromtimestamp(h*3600,D.UTC); b=f"https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{d:%Y%m%d}/conus/hrrr.t{d:%H}z.wrfsfcf01.grib2"
    try:
        L=[x.split(":") for x in get(b+".idx").decode().splitlines()]; o={}
        for i,x in enumerate(L):
            k="p" if x[3]=="APCP" and x[5].startswith("0-1 hour") else "c" if x[3]=="TCDC" and x[4]=="entire atmosphere" else "t" if x[3]=="TMP" and x[4]=="2 m above ground" else None
            if k and k not in o: o[k]=get(b,(int(x[1]),int(L[i+1][1])-1))
        return h,o
    except Exception as e: return h,repr(e)[:80]
def val(b):
    global tree
    g=ec.codes_new_from_message(b); v=ec.codes_get_values(g)
    if tree is None:
        la,lo=ec.codes_get_array(g,"latitudes"),ec.codes_get_array(g,"longitudes"); lo=np.where(lo>180,lo-360,lo); tree=cKDTree(np.c_[la,lo*np.cos(np.radians(40))]).query([(a,b*np.cos(np.radians(40))) for _,a,b in pts])[1]
    ec.codes_release(g); return v[tree]
out={}
with ThreadPoolExecutor(4) as ex:
    for i in range(0,len(H),40):
        for h,o in ex.map(raw,H[i:i+40]):
            if isinstance(o,str) or "p" not in o: print(h,o if isinstance(o,str) else list(o),flush=True); continue
            out[h]={k:[round(float(x),2) for x in val(b)] for k,b in o.items()}
        json.dump({"pts":[p[0] for p in pts],"v":out},open(f"hrrr-{m}.json","w")); print(i,len(out),flush=True)
print("DONE")
