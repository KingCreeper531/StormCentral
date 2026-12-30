# Stored 00 UTC runs, temperature only. fetch.py REGIONFOLDER FROM TO. PAUSE: seconds between two files. Stops at MAX requests (about two a read), so a day's limit holds.
import sys,json,os,asyncio,datetime as dt,numpy as np,logging; import s3fs; from omfiles import OmFileReaderAsync as R
logging.disable(50); G=sys.argv[1]; A,B=map(dt.date.fromisoformat,sys.argv[2:4]); MAX=int(os.environ.get('MAX','100000')); D=json.load(open(f'{G}/places.json')); C=D['C']; N=len(D['P']); os.makedirs(f'{G}/runs',exist_ok=True); done=0
async def main():
    global done
    fs=s3fs.S3FileSystem(anon=True,asynchronous=True,config_kwargs=dict(max_pool_connections=12,retries=dict(max_attempts=6)),default_block_size=2**16); await fs.set_session(); sem=asyncio.Semaphore(4); d=A
    while d<=B:
        for m in C:
            f=f'{G}/runs/{m}_temperature_2m_{d}.npz'; b=f'openmeteo/data_run/{m}/{d:%Y/%m/%d}/0000Z/'
            if os.path.exists(f): continue
            if done+2*N>MAX: print('limit reached at',d,m,'- go on tomorrow'); return
            try: vt=json.loads(await fs._cat_file(b+'meta.json'))['valid_times']; o=await R.from_fsspec(fs,b+'temperature_2m.om')
            except FileNotFoundError: print('missing',m,d,flush=True); continue
            r0=dt.datetime(d.year,d.month,d.day,tzinfo=dt.timezone.utc).timestamp(); h=np.array([(dt.datetime.strptime(x,'%Y-%m-%dT%H:%MZ').replace(tzinfo=dt.timezone.utc).timestamp()-r0)/3600 for x in vt])[-o.shape[-1]:]; q=h<=216; X=np.full((N,q.sum()),np.nan,np.float32)
            async def one(k):
                j,i,_=C[m][k]
                for a in range(5):
                    try:
                        async with sem: X[k]=(await o.read_array((slice(j,j+1),slice(i,i+1),slice(0,int(q.sum()))))).ravel()
                        return
                    except Exception as e: err=e; await asyncio.sleep(1+2*a)
                raise err
            await asyncio.gather(*[one(k) for k in range(N)]); np.savez_compressed(f,h=h[q],x=X); done+=2*N+4; await asyncio.sleep(float(os.environ.get('PAUSE','0')))
        d+=dt.timedelta(1)
asyncio.run(main()); print(G,'requests, about',done,'files',len(os.listdir(f'{G}/runs')))
