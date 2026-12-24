"""Which volumes each case needs. hail: all that ended from 7 min before the hour to its end, radars within 200 km of the box. tops: the newest three before the airport radar's scan ends, within 230 km."""
import sys,json,math; sys.path.insert(0,"."); from s3 import *
from concurrent.futures import ThreadPoolExecutor
RS=json.load(open("../../stick/radars.json")); RS=[r for r in RS if r[0] not in("KLIX",)]+[["KLIX","LA",30.3367,-89.8256,7]]
C=json.load(open("../data/cases.json")); TC=json.load(open("../data/topcases.json")); TD=json.load(open("../data/tdwr.json"))
def near(la,lo,box):
    n,w,h,wd=box; a=min(n,max(n-h,la)); o=min(w+wd,max(w,lo)); return math.hypot((a-la)*111.2,(o-lo)*111.2*math.cos(math.radians(la)))
def sec(k): m=re.search(r"(\d{8})_(\d{6})",k); return dt.datetime.strptime(m[1]+m[2],"%Y%m%d%H%M%S")
def vols(s,a,b):
    r=[]
    for d in sorted({a.date(),b.date()}): r+=[(k,z) for k,m,z in ls(L2,f"{d:%Y/%m/%d}/{s}/",all=True) if not k.endswith("_MDM") and "_V0" in k]
    r=sorted((sec(k),k,z) for k,z in r); return [(t,(r[i+1][0] if i+1<len(r) and (r[i+1][0]-t).total_seconds()<900 else t+dt.timedelta(seconds=300)),k,z) for i,(t,k,z) in enumerate(r)]
