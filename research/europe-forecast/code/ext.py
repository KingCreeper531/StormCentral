# point forecasts for all stations from Open-Meteo's per-run files (byte ranges only)
import sys; sys.path.insert(0,'scr')
import asyncio,json,os,time,numpy as np,s3fs,datetime as dt,logging
from omfiles import OmFileReaderAsync as R
from grid import grid,hs
logging.disable(50)
st=json.load(open('w/sel.json')); C=json.load(open('w/cells.json'))['best_match']
UV=['temperature_2m','precipitation','cloud_cover','wind_gusts_10m','wind_u_component_10m','wind_v_component_10m']; SP=['temperature_2m','precipitation','cloud_cover','wind_gusts_10m','wind_speed_10m']
V={'ecmwf_ifs':UV+['snowfall_water_equivalent','temperature_2m_max','temperature_2m_min'],'dwd_icon_eu_native':UV+['snowfall_water_equivalent'],'dwd_icon_global_native':UV,'dwd_icon_d2_native':UV,'ecmwf_aifs025_single':UV,'meteofrance_arpege_europe':UV,'ncep_gfs013':UV,'meteofrance_arome_france_hd':UV,
 'ukmo_global_deterministic_10km':SP,'cmc_gem_gdps_15km':SP,'ukmo_uk_deterministic_2km':SP,'metno_nordic_pp':SP,'knmi_harmonie_arome_netherlands':SP,'dmi_harmonie_arome_europe':SP}
def cells(m):
    """Open-Meteo's own rule: the nearest cell, unless it is sea or >100 m off in height; then the best of the cells around it"""
    f=f'w/static/idx_{m}.json'
    if os.path.exists(f): return json.load(open(f))
    g=grid(m); r=hs(m); sh=r.shape; H=r[:,:]; out=[]
    for s,c in zip(st,C):
        la,lo,el=s['lat'],s['lon'],c[2]
        if hasattr(g,'lat') and not hasattr(g,'nx'):
            d=(g.lat-la)**2+((g.lon-lo)*np.cos(np.radians(la)))**2; o=np.argpartition(d,9)[:9]; o=o[np.argsort(d[o])]
            if d[o[0]]>.05**2+.1**2: out.append(None); continue
            cand=[(0,int(k)) for k in o]
        elif hasattr(g,'nx'):
            j=int(np.abs(g.lat-la).argmin()); cand=[g.ix(la,lo)]
            for jj in(j-1,j,j+1):
                x=(lo%360)/(360/g.nx[jj]); cand+=[(0,int(g.off[jj]+int(round(x)+q)%g.nx[jj])) for q in(-1,0,1)]
        else:
            j,i=g.ix(la,lo)
            if not(1<=j<sh[0]-1 and 1<=i<sh[1]-1): out.append(None); continue
            cand=[(j,i)]+[(j+a,i+b) for a in(-1,0,1) for b in(-1,0,1)]
        h=[float(H[c]) for c in cand]
        k=0
        if h[0]<=-999 or abs(h[0]-el)>100 or h[0]!=h[0]:
            q=[abs(x-el) if x>-999 and x==x else 1e9 for x in h]; k=int(np.argmin(q)); k=k if q[k]<1e9 else 0
        out.append([cand[k][0],cand[k][1],h[k] if h[k]==h[k] else -999.])
    json.dump(out,open(f,'w')); return out
async def main(models,days):
    fs=s3fs.S3FileSystem(anon=True,asynchronous=True,config_kwargs=dict(max_pool_connections=90,retries=dict(max_attempts=6)),default_block_size=2**16); await fs.set_session(); sem=asyncio.Semaphore(70)
    for d in days:
        for m in models:
            f=f'w/run/{m}_{d:%Y%m%d}.npz'
            if os.path.exists(f): continue
            cl=cells(m); ks=[k for k,c in enumerate(cl) if c]; b=f'openmeteo/data_run/{m}/{d:%Y/%m/%d}/0000Z/'; t0=time.time()
            try: vt=json.loads(await fs._cat_file(b+'meta.json'))['valid_times']
            except Exception as e: print('nometa',m,d,repr(e)[:60],flush=True); continue
            h=np.array([(dt.datetime.strptime(v,'%Y-%m-%dT%H:%MZ')-dt.datetime(d.year,d.month,d.day)).total_seconds()/3600 for v in vt]); keep=h<=192; o={'h':h[keep]}
            async def var(v):
                try: r=await R.from_fsspec(fs,b+v+'.om')
                except Exception as e: print('no',m,d,v,repr(e)[:60],flush=True); return
                n=r.shape[-1]; off=len(h)-n; A=np.full((len(st),len(h)),np.nan,np.float32)
                async def one(k):
                    j,i,_=cl[k]
                    for t in range(4):
                        try:
                            async with sem: A[k,off:]=(await r.read_array((slice(j,j+1),slice(i,i+1),slice(0,n)))).ravel()
                            return
                        except Exception as e: err=e; await asyncio.sleep(1+2*t)
                    print('fail',m,d,v,k,repr(err)[:80],flush=True)
                await asyncio.gather(*[one(k) for k in ks]); o[v]=A[:,keep]
            await asyncio.gather(*[var(v) for v in V[m]])
            np.savez_compressed(f+'.tmp.npz',**o); os.rename(f+'.tmp.npz',f); print(m,d,len(ks),len(o)-1,round(time.time()-t0,1),flush=True)
if __name__=='__main__':
    a=sys.argv; days=[dt.date(2026,10,7)+dt.timedelta(k) for k in range(77)]
    asyncio.run(main(a[1].split(','),days[int(a[2]):int(a[3])] if len(a)>3 else days))
