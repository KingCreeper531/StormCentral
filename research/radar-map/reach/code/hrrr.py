"""What NOAA's short forecast (HRRR, a run at least 75 minutes old) expects at the points at the minute the ground is read. python3 hrrr.py [frame ...] -> ../data/hrrr/<frame>.npz"""
import os,sys,json,glob,math,datetime as dt,numpy as np,urllib.request,eccodes as ec,time
from sat import win
H=os.path.dirname(os.path.abspath(__file__)); U="https://noaa-hrrr-bdp-pds.s3.amazonaws.com/"
WANT={"PRATE:surface":"pr","REFC:entire atmosphere":"rc","REFD:1000 m above ground":"rd","TMP:2 m above ground":"t2","CSNOW:surface":"sn"}
def ij(la,lo):
    a=6371229.; p1=math.radians(38.5); l0=math.radians(-97.5); n=math.sin(p1); F=math.cos(p1)*math.tan(math.pi/4+p1/2)**n/n; r=lambda p:a*F/np.tan(np.pi/4+np.radians(p)/2)**n
    xy=lambda la,lo:(r(la)*np.sin(n*(np.radians(lo)-l0)),a*F/math.tan(math.pi/4+p1/2)**n-r(la)*np.cos(n*(np.radians(lo)-l0))); x0,y0=xy(21.138123,237.280472-360); x,y=xy(la,lo); return np.round((y-y0)/3000).astype(int),np.round((x-x0)/3000).astype(int)
def rng(u,a,b):
    for k in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={"Range":f"bytes={a}-{b}"} if a is not None else {}),timeout=60).read()
        except Exception as e: err=e; time.sleep(2)
    raise err
def hour(run,fh):
    u=U+f"hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsfcf{fh:02d}.grib2"; L=[x.split(":") for x in rng(u+".idx",None,None).decode().split("\n") if x]; o={}; n=0
    for i,x in enumerate(L):
        k=WANT.get(x[3]+":"+x[4])
        if not k or k in o or ("fcst" in x[5] and "-" in x[5]): continue
        b=rng(u,int(x[1]),int(L[i+1][1])-1 if i+1<len(L) else ""); n+=len(b); g=ec.codes_new_from_message(b); o[k]=ec.codes_get_values(g).reshape(1059,1799).astype(np.float32); ec.codes_release(g)
    return o,n
if __name__=="__main__":
    os.makedirs(H+"/../data/hrrr",exist_ok=True); F={f["id"]:f for f in json.load(open(H+"/../../stick-reach/frames.json"))["frames"]}
    for p in sorted(glob.glob(H+"/../data/x/*.npz")):
        i=os.path.basename(p)[:-4]; out=H+f"/../data/hrrr/{i}.npz"
        if (len(sys.argv)>1 and i not in sys.argv[1:]) or os.path.exists(out): continue
        z=np.load(p); J,I=ij(z["la"],z["lo"]); T=dt.datetime.strptime(F[i]["time"],"%Y-%m-%dT%H:%M:%SZ"); run=(T-dt.timedelta(minutes=75)).replace(minute=0,second=0); V=T+dt.timedelta(minutes=10); a=V.replace(minute=0,second=0); fh=int((a-run).total_seconds()//3600); w=(V-a).total_seconds()/3600
        try: (A,n1),(B,n2)=hour(run,fh),hour(run,fh+1)
        except Exception as e: print(i,"no forecast",e,flush=True); continue
        d={}
        for k in A:
            m=(1-w)*A[k]+w*B[k] if k!="pr" else ((1-w)*A[k]+w*B[k])*3600
            d[k]=win(m,J,I,0,np.nanmean); d[k+"mean"]=win(m,J,I,3,np.nanmean); d[k+"max"]=win(np.maximum(A[k],B[k])*(3600 if k=="pr" else 1),J,I,5,np.nanmax)
            if k=="pr": d["prf"]=win((m>=.1).astype(np.float32),J,I,6,np.nanmean)
        np.savez_compressed(out,**{k:v.astype(np.float32) for k,v in d.items()}); print(i,run,fh,"MB %.1f"%((n1+n2)/1e6),flush=True)
