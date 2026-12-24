"""When is a storm really at the spot the list gives? The list's place and motion against the same radar's lowest reflectivity scan (N0B, its own time), for d km along the motion and c km across."""
import sys,os,re,io,glob,warnings,numpy as np,pandas as pd,urllib.request as u
from concurrent.futures import ProcessPoolExecutor as P
warnings.filterwarnings("ignore"); import logging; logging.disable(50)
S=os.path.dirname(os.path.abspath(__file__)); B="https://unidata-nexrad-level3.s3.amazonaws.com/"
def get(url):
    for _ in range(3):
        try: return u.urlopen(url,timeout=60).read()
        except Exception: pass
def sweep(key):
    from metpy.io import Level3File
    f=f"{S}/l3/{key}"
    if not os.path.exists(f):
        b=get(B+key)
        if not b: return None
        open(f,"wb").write(b)
    try:
        l=Level3File(f); d=l.sym_block[0][0]; z=np.asarray(l.map_data(d["data"]),float); az=np.asarray(d["start_az"][:-1] if len(d["start_az"])>len(z) else d["start_az"],float)
        t=l.metadata; o=np.argsort(az); return az[o],np.nan_to_num(z[o],nan=0.),l.lat,l.lon,t
    except Exception as e: return None
D=np.arange(-12,20.1,1.); C=np.arange(-8,8.1,2.)
def job(a):
    day,radar,h0=a; import datetime as dt
    fs=[pd.read_csv(f,na_values=["None"],on_bad_lines="skip") for f in glob.glob(f"{S}/raw/{day}-*.csv") if os.path.getsize(f)>200]
    c=pd.concat(fs); c=c[c.NEXRAD==radar].copy()
    if not len(c): return None
    c["t"]=pd.to_datetime(c.VALID.astype(str),format="%Y%m%d%H%M"); T0=pd.Timestamp(day)+pd.Timedelta(hours=h0); vols=np.sort(c.t.unique()); 
    nxt=dict(zip(vols[:-1],np.diff(vols)/np.timedelta64(60,"s")))
    c=c[(c.t>=T0)&(c.t<T0+pd.Timedelta(hours=2))&(c.MAX_DBZ>=55)&(c.SKNT>=10)&c.RANGE.between(30,140)]
    if len(c)<5: return None
    keys=[]
    for h in range(-1,3):
        q=(T0+pd.Timedelta(hours=h)).strftime("%Y_%m_%d_%H"); x=get(f"{B}?list-type=2&prefix={radar}_N0B_{q}&max-keys=100") or b""; keys+=re.findall(rf"{radar}_N0B_\d{{4}}(?:_\d\d){{5}}",x.decode())
    keys=sorted(set(keys)); kt=[pd.Timestamp(dt.datetime.strptime(k[8:],"%Y_%m_%d_%H_%M_%S")) for k in keys]; sw={}
    out=[]
    for r in c.itertuples():
        v=r.SKNT*1.852/60; hd=np.radians((r.DRCT+180)%360); ux,uy=np.sin(hd),np.cos(hd)
        for k,tk in zip(keys,kt):
            m=(tk-r.t).total_seconds()/60
            if not -1.<=m<=31: continue
            if k not in sw: sw[k]=sweep(k)
            if sw[k] is None: continue
            az,z,la,lo,_=sw[k]
            x0=(r.LON-lo)*111.195*np.cos(np.radians((r.LAT+la)/2)); y0=(r.LAT-la)*111.195
            X=x0+ux*(v*m)+ux*D[:,None]+uy*C[None,:]; Y=y0+uy*(v*m)+uy*D[:,None]-ux*C[None,:]
            s=np.zeros_like(X)
            for ex,ey in ((0,0),(1.5,0),(-1.5,0),(0,1.5),(0,-1.5)):
                R=np.hypot(X+ex,Y+ey); A=np.degrees(np.arctan2(X+ex,Y+ey))%360
                i=np.searchsorted(az,A)%len(az); j=(R/.25).astype(int); ok=j<z.shape[1]; s+=np.where(ok,z[(i-1)%len(az),np.minimum(j,z.shape[1]-1)],0)/5
            out.append(dict(day=day,radar=radar,id=r.STORM_ID,t=r.t,m=m,kt=r.SKNT,rng=r.RANGE,hgt=r.MAZ_DBZ_H,vol=nxt.get(np.datetime64(r.t),np.nan),s=s.astype("f4")))
    return out
if __name__=="__main__":
    import pickle
    jobs=[(a.split(":")[0],a.split(":")[1],int(a.split(":")[2])) for a in sys.argv[2:]]
    with P(4) as p: o=[x for r in p.map(job,jobs) if r for x in r]
    pickle.dump((D,C,o),open(f"{S}/{sys.argv[1]}.lag","wb")); print(len(o),"storm looks",len({(x["radar"],x["id"],str(x["t"])) for x in o}),"storm scans")
