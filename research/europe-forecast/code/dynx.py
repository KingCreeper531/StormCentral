# seasons tier: station points from dynamical.org's archives (AWS), nearest cell
import icechunk,zarr,sys,os,json,numpy as np,time
from concurrent.futures import ThreadPoolExecutor as T
W={'iconeu':('dynamical-dwd-icon-eu','dwd-icon-eu-forecast-5-day/v0.2.0.icechunk',['temperature_2m','precipitation_surface','total_cloud_cover_atmosphere','wind_gust_10m','wind_u_10m','wind_v_10m']),
'aifs':('dynamical-ecmwf-aifs-single','ecmwf-aifs-single-forecast/v0.1.0.icechunk',['temperature_2m','precipitation_surface','total_cloud_cover_atmosphere','wind_u_10m','wind_v_10m']),
'gfs':('dynamical-noaa-gfs','noaa-gfs-forecast/v0.2.7.icechunk',['temperature_2m','precipitation_surface','total_cloud_cover_atmosphere','wind_u_10m','wind_v_10m'])}
n=sys.argv[1]; b,p,VV=W[n]; st=json.load(open('w/sel.json')); os.makedirs('w/dyn',exist_ok=True)
r=icechunk.Repository.open(icechunk.s3_storage(bucket=b,prefix=p,region='us-west-2',anonymous=True)); g=zarr.open_group(r.readonly_session('main').store,mode='r')
lat=g['latitude'][:];lon=g['longitude'][:];ti=g['init_time'][:].astype('int64');lead=g['lead_time'][:].astype(float)/3600
nl=int((lead<=192).sum()); J=np.array([int(np.abs(lat-s['lat']).argmin()) for s in st]);I=np.array([int(np.abs(lon-s['lon']).argmin()) for s in st])
inn=np.array([lat.min()-.1<s['lat']<lat.max()+.1 and lon.min()-.1<s['lon']<lon.max()+.1 for s in st])
a=g[VV[0]]; cy,cx=a.chunks[-2:]; blocks=sorted({(j//cy,i//cx) for j,i,q in zip(J,I,inn) if q})
if '--info' in sys.argv: print(n,len(blocks),{v:dict(g[v].attrs).get('units') for v in VV},nl); 
def rd(t,v):
    a=g[v]; o=np.full((len(st),nl),np.nan,np.float32)
    for y,x in blocks:
        q=np.where(inn&(J//cy==y)&(I//cx==x))[0]; d=a[t,:nl,y*cy:(y+1)*cy,x*cx:(x+1)*cx]; o[q]=d[:,J[q]-y*cy,I[q]-x*cx].T
    return v,o
D=[np.datetime64(d) for d in sys.argv[2:4]]; step=int(sys.argv[4]); days=np.arange(D[0],D[1],step)
for d in days:
    f=f'w/dyn/{n}_{str(d).replace("-","")}.npz'
    if os.path.exists(f): continue
    t=np.where(ti==d.astype('datetime64[s]').astype('int64'))[0]
    if not len(t): print('none',n,d,flush=True); continue
    t0=time.time()
    try:
        with T(3) as ex: o=dict(ex.map(lambda v:rd(int(t[0]),v),VV))
    except Exception as e: print('ERR',n,d,repr(e)[:120],flush=True); continue
    np.savez_compressed(f+'.tmp.npz',h=lead[:nl],**o); os.rename(f+'.tmp.npz',f); print(n,d,round(time.time()-t0,1),flush=True)
