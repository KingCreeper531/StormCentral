import sys,json,os,asyncio,datetime as dt,numpy as np,logging,time; import s3fs; from omfiles import OmFileReaderAsync as R
logging.disable(50); D=json.load(open('in/places.json')); C=D['C']; N=len(D['P']); A,B=map(dt.date.fromisoformat,sys.argv[1:3])
V={'ecmwf_ifs':['temperature_2m','wind_u_component_10m','wind_v_component_10m'],'ecmwf_aifs025_single':['temperature_2m'],'ncep_gfs013':['temperature_2m'],'dwd_icon_global_native':['temperature_2m']}
async def main():
    fs=s3fs.S3FileSystem(anon=True,asynchronous=True,config_kwargs=dict(max_pool_connections=50,retries=dict(max_attempts=6)),default_block_size=2**16); await fs.set_session(); sem=asyncio.Semaphore(30); d=A
    while d<=B:
        for m in V:
            for v in V[m]:
                f=f'in/runs/{m}_{v}_{d}.npz'
                if os.path.exists(f): continue
                b=f'openmeteo/data_run/{m}/{d:%Y/%m/%d}/0000Z/'
                try: vt=json.loads(await fs._cat_file(b+'meta.json'))['valid_times']; o=await R.from_fsspec(fs,b+v+'.om')
                except FileNotFoundError: print('missing',m,v,d,flush=True); continue
                r0=dt.datetime(d.year,d.month,d.day,tzinfo=dt.timezone.utc).timestamp(); h=np.array([(dt.datetime.strptime(x,'%Y-%m-%dT%H:%MZ').replace(tzinfo=dt.timezone.utc).timestamp()-r0)/3600 for x in vt])[-o.shape[-1]:]; q=h<=216; X=np.full((N,q.sum()),np.nan,np.float32)
                async def one(k):
                    j,i,_=C[m][k]
                    for a in range(5):
                        try:
                            async with sem: X[k]=(await o.read_array((slice(j,j+1),slice(i,i+1),slice(0,int(q.sum()))))).ravel()
                            return
                        except Exception as e: err=e; await asyncio.sleep(1+2*a)
                    raise err
                await asyncio.gather(*[one(k) for k in range(N)]); np.savez_compressed(f,h=h[q],x=X)
        d+=dt.timedelta(1)
    print('done',len(os.listdir('in/runs')),flush=True)
asyncio.run(main())
