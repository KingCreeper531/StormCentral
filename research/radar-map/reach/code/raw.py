"""Every file a server would have had for one moment: the radars' small files and the short forecast's three rain fields. python3 raw.py <stick folder> <frame> <out folder>"""
import sys; A=sys.argv; sys.argv=[A[0],A[1]]
from extract import *
import urllib.request
f=[x for x in json.load(open(ROOT+"/frames.json"))["frames"] if x["id"]==A[2]][0]; T=K.when(f); D=A[3]; os.makedirs(D,exist_ok=True); m=dt.timedelta; t0=time.time()
HID=[bool((BL[i,0,:,:250]>50).any()) for i in range(len(RADARS))]
def one(ir):
    i,r=ir; c=r[0][1:]; b=newest(c,"N0B",T,lambda x:there(x)<=T and ktime(x[0])>T-m(minutes=12),25)
    if not b: return r[0],None
    kb=ktime(b[0]); o={}
    for p in("N0B","N0H","N0C","EET","N1B","N1H")+(("NAB","NBB","N2B","N3B") if HID[i] else ()):
        x=b if p=="N0B" else newest(c,p,T,(lambda x:ktime(x[0])<=kb and ktime(x[0])>kb-m(minutes=12)) if p in("N0H","N0C") else (lambda x:there(x)<=T and ktime(x[0])>T-m(minutes=20)),25)
        if x:
            try: open(D+"/"+x[0],"wb").write(get(L3+"/"+x[0])); o[p]=[x[0],x[2],int((T-ktime(x[0])).total_seconds())]
            except Exception as e: print(x[0],e)
    return r[0],o
with ThreadPoolExecutor(10) as ex: L=dict(ex.map(one,enumerate(RADARS)))
# the short forecast: the newest run at least 75 minutes old, the two hours around the minute the ground is read
U="https://noaa-hrrr-bdp-pds.s3.amazonaws.com/"; run=(T-m(minutes=75)).replace(minute=0,second=0); V=T+m(minutes=10); a=V.replace(minute=0,second=0); fh=int((a-run).total_seconds()//3600); H_={"w":(V-a).total_seconds()/3600,"run":str(run)}; nb=0
W={"PRATE:surface":"pr","REFC:entire atmosphere":"rc","REFD:1000 m above ground":"rd"}
def rng(u,h={}):
    for k in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers=h),timeout=60).read()
        except Exception as e: err=e; time.sleep(2)
    raise err
for q in(0,1):
    u=U+f"hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsfcf{fh+q:02d}.grib2"; I=[x.split(":") for x in rng(u+".idx").decode().split("\n") if x]; done=set()
    for i,x in enumerate(I):
        k=W.get(x[3]+":"+x[4])
        if not k or k in done or ("fcst" in x[5] and "-" in x[5]): continue
        done.add(k); b=rng(u,{"Range":f"bytes={x[1]}-{int(I[i+1][1])-1 if i+1<len(I) else ''}"}); nb+=len(b); open(D+f"/hrrr_{k}{q}.grib2","wb").write(b)
json.dump(dict(radars={k:v for k,v in L.items() if v},hrrr=H_),open(D+"/list.json","w")); print(A[2],sum(v is not None for v in L.values()),"radars, with all tilts:",sum(HID),"| radar MB %.1f, forecast MB %.1f, %.0f s"%(sum(x[1] for v in L.values() if v for x in v.values())/1e6,nb/1e6,time.time()-t0),flush=True)
