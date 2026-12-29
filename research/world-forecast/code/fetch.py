import sys,json,os,asyncio,datetime as dt,numpy as np,pandas as pd,logging,time
sys.path.insert(0,'../europe-forecast/code')  # grid.py, on the branch own-europe-forecast
import s3fs; from omfiles import OmFileReaderAsync as R, OmFileReader as F; from grid import Gauss,LL
logging.disable(50); P=pd.read_csv('stations.csv',keep_default_na=False); N=len(P)
G={'ecmwf_ifs':Gauss('x'),'ecmwf_aifs025_single':LL('x',-90,-180,.25,.25)}
V={'ecmwf_ifs':['temperature_2m','wind_u_component_10m','wind_v_component_10m','precipitation'],'ecmwf_aifs025_single':['temperature_2m']}
C={}
def pick(m,H,la,lo,el):
    """like the live service: the nearest square if it is land and within 100 m of the height, else the land square around it that is nearest in height"""
    g=G[m]; j,i=g.ix(la,lo)
    if m=='ecmwf_ifs':
        r=int(np.searchsorted(g.off,i,'right')-1); n=[(0,i)]
        for q in (r-1,r,r+1):
            if 0<=q<len(g.nx):
                c=int(round((lo%360)/(360/g.nx[q]))); n+=[(0,int(g.off[q]+(c+k)%g.nx[q])) for k in(-1,0,1)]
        e=[float(H[0,x]) for _,x in n]
    else:
        n=[(j,i%1440)]+[(min(max(j+a,0),720),(i+b)%1440) for a in(-1,0,1) for b in(-1,0,1)]; e=[float(H[a,b]) for a,b in n]
    if e[0]>-999 and abs(e[0]-el)<=100: return (*n[0],e[0])
    L=[(abs(x-el),k) for k,x in enumerate(e) if x>-999]
    return (*n[0],e[0]) if not L else (*n[min(L)[1]],e[min(L)[1]])
for m in G:
    H=F(f'static/{m}.om')[:]; H=np.where(np.isfinite(H),H,-999); C[m]=[pick(m,H,a,b,e) for a,b,e in zip(P.lat,P.lon,P.el)]
    e=np.array([x[2] for x in C[m]]); q=e>-999; print(m,'all sea around',int((~q).sum()),'>300 m',int((np.abs(e-P.el.values)[q]>300).sum()),'median |diff|',np.median(np.abs(e-P.el.values)[q]))
json.dump(C,open('cells.json','w'))
async def main():
    fs=s3fs.S3FileSystem(anon=True,asynchronous=True,config_kwargs=dict(max_pool_connections=60,retries=dict(max_attempts=6)),default_block_size=2**16); await fs.set_session(); sem=asyncio.Semaphore(40)
    d=dt.date(2026,10,1)
    while d<=dt.date(2026,11,20):
        for m in G:
            for v in V[m]:
                f=f'runs/{m}_{v}_{d}.npz'
                if os.path.exists(f): continue
                b=f'openmeteo/data_run/{m}/{d:%Y/%m/%d}/0000Z/'; t0=time.time()
                try: vt=json.loads(await fs._cat_file(b+'meta.json'))['valid_times']; o=await R.from_fsspec(fs,b+v+'.om')
                except FileNotFoundError: print('missing',m,v,d,flush=True); continue
                r0=dt.datetime(d.year,d.month,d.day,tzinfo=dt.timezone.utc).timestamp(); h=np.array([(dt.datetime.strptime(x,'%Y-%m-%dT%H:%MZ').replace(tzinfo=dt.timezone.utc).timestamp()-r0)/3600 for x in vt])[-o.shape[-1]:]; X=np.full((N,len(h)),np.nan,np.float32)
                async def one(k):
                    j,i,_=C[m][k]
                    for a in range(5):
                        try:
                            async with sem: X[k]=(await o.read_array((slice(j,j+1),slice(i,i+1),slice(0,len(h))))).ravel()
                            return
                        except Exception as e: err=e; await asyncio.sleep(1+2*a)
                    raise err
                await asyncio.gather(*[one(k) for k in range(N)]); np.savez_compressed(f,h=h,x=X)
        print(d,round(time.time()-t0,1),o.shape,flush=True); d+=dt.timedelta(3)
asyncio.run(main())
