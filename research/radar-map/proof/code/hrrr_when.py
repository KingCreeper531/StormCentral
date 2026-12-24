"""When is NOAA's short forecast really there? For recent runs: minutes from the run's hour to when hours 1, 2 and 3 are in the store. The reach job assumed 75 minutes after the hour at the earliest."""
import urllib.request,re,datetime as dt,numpy as np,random
from concurrent.futures import ThreadPoolExecutor
U="https://noaa-hrrr-bdp-pds.s3.amazonaws.com/"; now=dt.datetime(2026,12,24,0); random.seed(4); runs=[now-dt.timedelta(hours=h) for h in range(0,72)]+[now-dt.timedelta(hours=random.randrange(72,24*400)) for _ in range(120)]
def one(r):
    o=[]
    for f in(1,2,3):
        k=f"hrrr.{r:%Y%m%d}/conus/hrrr.t{r:%H}z.wrfsfcf{f:02d}.grib2.idx"
        try:
            with urllib.request.urlopen(urllib.request.Request(U+k,method="HEAD"),timeout=30) as q: m=dt.datetime.strptime(q.headers["Last-Modified"],"%a, %d %b %Y %H:%M:%S %Z"); o.append((m-r).total_seconds()/60)
        except Exception as e: o.append(np.nan)
    return o
with ThreadPoolExecutor(8) as ex: X=np.array(list(ex.map(one,runs)))
for n,x in(("last 72 runs",X[:72]),("120 random runs of the last 400 days",X[72:])):
    for i in range(3): v=x[:,i]; g=v[np.isfinite(v)]; print(n,"hour",i+1,"there after min: middle %.0f, 90%% %.0f, most %.0f | not there: %d | later than 75: %.1f%%"%(np.median(g),np.percentile(g,90),g.max(),np.isnan(v).sum(),100*np.mean(g>75)))
