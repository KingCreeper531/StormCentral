"""The third count in NEXT-TEST.md: best match and mix both from the newest runs there were at 06, 12 and 18 UTC. For information only.
  third_count.py WORK fetch FROM TO    every stored run at the places (Open-Meteo's bucket on AWS); no Open-Meteo call
  MIX_JS=... third_count.py WORK score FROM TO    after `next_test.py WORK reports FROM TO`
What reckons is next_test.py of the frozen commit, which has to lie beside this file. Only two things are put in its place: the
moments (`RUNS`) and where a value for an hour comes from (`on`)."""
import sys,os,re,json,glob,asyncio,datetime as dt
import numpy as np
W,step=sys.argv[1:3]; A,B=map(dt.date.fromisoformat,sys.argv[3:5]); HERE=os.path.dirname(os.path.abspath(__file__)); UTC=dt.timezone.utc; H=3600
import hashlib; src=open(f'{HERE}/next_test.py').read(); assert hashlib.sha256(src.encode()).hexdigest()=='c86d6d70958caaf956f1401ce1ebe78f91e8a3abb991ad0d56bafb3c5340faba','not the frozen next_test.py'
BACK=40*H   # how far back a run may lie
os.makedirs(f'{W}/third/runs',exist_ok=True)
if not os.path.exists(f'{W}/third/reports'): os.symlink(os.path.abspath(f'{W}/reports'),f'{W}/third/reports')
head=src[:src.index("if step=='fetch': asyncio.run(fetch())")]; keep=sys.argv; sys.argv=['x',f'{W}/third','third',str(A),str(B)]; F={'__name__':'frozen','__file__':f'{HERE}/next_test.py'}; exec(compile(head,'next_test.py','exec'),F); sys.argv=keep
P,N,NAMES=F['P'],F['N'],F['NAMES']; day=lambda d,h=0:int(dt.datetime(d.year,d.month,d.day,h,tzinfo=UTC).timestamp())
MOMENTS=[day(A-dt.timedelta(5)+dt.timedelta(k),h) for k in range((B-A).days+6) for h in(6,12,18)]

async def fetch():
    import s3fs,logging; from omfiles import OmFileReaderAsync as R
    logging.disable(50); fs=s3fs.S3FileSystem(anon=True,asynchronous=True,config_kwargs=dict(max_pool_connections=80,retries=dict(max_attempts=6)),default_block_size=2**16); await fs.set_session(); sem=asyncio.Semaphore(60)
    d=A-dt.timedelta(7); lost=[]
    while d<=B:
        for m,name in NAMES.items():
            ks=[k for k,p in enumerate(P) if m in p['cells']]
            try: runs=sorted(int(x.rstrip('/').split('/')[-1][:2]) for x in await fs._ls(f'openmeteo/data_run/{name}/{d:%Y/%m/%d}',detail=False))
            except FileNotFoundError: runs=[]
            if len(runs)<(4 if m in('glo','ifs','aifs','arp','ukg') else 8): lost.append(f'{m} {d}: {runs}')
            for h in runs:
                r=day(d,h); f=F['f_run'](m,r)
                if os.path.exists(f) or r>MOMENTS[-1]: continue
                b=f'openmeteo/data_run/{name}/{d:%Y/%m/%d}/{h:02d}00Z/'
                try: j=json.loads(await fs._cat_file(b+'meta.json')); o=await R.from_fsspec(fs,b+'temperature_2m.om')
                except FileNotFoundError: lost.append(f'{m} {d} {h:02d}: no temperature'); continue
                made=dt.datetime.fromisoformat(j['created_at'].replace('Z','+00:00')).timestamp(); hs=np.array([(dt.datetime.strptime(v,'%Y-%m-%dT%H:%MZ').replace(tzinfo=UTC).timestamp()-r)/H for v in j['valid_times']])[-o.shape[-1]:]; X=np.full((N,len(hs)),np.nan,np.float32)
                async def one(k):
                    a_,i,_=P[k]['cells'][m]
                    for a in range(5):
                        try:
                            async with sem: X[k]=(await o.read_array((slice(a_,a_+1),slice(i,i+1),slice(0,len(hs))))).ravel()
                            return
                        except Exception as e: err=e; await asyncio.sleep(1+2*a)
                    raise err
                await asyncio.gather(*[one(k) for k in ks]); np.savez_compressed(f+'.tmp.npz',h=hs,x=X,made=made); os.rename(f+'.tmp.npz',f)
        print(d,flush=True); d+=dt.timedelta(1)
    print('runs missing or fewer than usual:',lost)

class Runs(dict):
    __len__=lambda s:0   # the frozen program empties its store at 120 runs; here old ones are thrown out by age
def score():
    made={}
    for f in glob.glob(f'{W}/third/runs/*.npz'):
        m,r=os.path.basename(f)[:-4].rsplit('_',1); made.setdefault(m,[]).append((int(r),float(np.load(f)['made'])))
    F['_kept']=Runs(); series={}
    def newest(m,now):
        """(places, hours from 40 hours before `now` on): each hour from the newest run that has it and was there at `now`"""
        if (m,now) not in series:
            for key in [q for q in series if q[1]<now]: del series[key]
            for key in [q for q in F['_kept'].keys() if q[1]<now-BACK-24*H]: del F['_kept'][key]
            S=np.full((N,40+216),np.nan); there=sorted(r for r,at in made.get(m,[]) if at<=now and r>=now-BACK)
            for r in there:
                x=F['model'](m,r); a=(r-(now-BACK))//H; n=min(193,S.shape[1]-a); q=np.isfinite(x[:,:n]); S[:,a:a+n][q]=x[:,:n][q]
            series[(m,now)]=S if there else None
        return series[(m,now)]
    def on(names,r,k,time):
        now=r+8*H; o=np.full(len(time),np.nan); i=((time-(now-BACK))//H).astype(int)
        for m in names:
            S=newest(m,now)
            if S is None: return None
            q=(i>=0)&(i<S.shape[1])&~np.isfinite(o); o[q]=S[k,i[q]]
        return o
    F['on']=on; F['RUNS']=[t-8*H for t in MOMENTS]   # the frozen program puts "now" eight hours after a run
    import io,contextlib; out=io.StringIO()
    with contextlib.redirect_stdout(out): F['score']()
    print('THIRD COUNT, newest runs on both sides, at 06, 12 and 18 UTC. For information only: it decides nothing.')
    print('\n'.join(l for l in out.getvalue().splitlines() if not l.startswith('pass mark')))
if step=='fetch': asyncio.run(fetch())
else: score()
