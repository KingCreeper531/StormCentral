"""The test in NEXT-TEST.md. Work folder first, then the step:
  next_test.py WORK fetch FROM TO      temperatures of the stored runs at the places (Open-Meteo's bucket on AWS, byte ranges)
  next_test.py WORK reports FROM TO    airport reports (Iowa Environmental Mesonet)
  next_test.py WORK previous FROM TO   the live service's own past best match (previous-runs-api, about 430 calls for 28 days)
  next_test.py WORK score FROM TO      everything, once. MIX_JS: the bundle of mix.ts at the frozen commit
FROM and TO are the days forecast, YYYY-MM-DD, both included."""
import sys,os,json,time,asyncio,subprocess,datetime as dt,urllib.request as ur,urllib.parse as up,warnings
from zoneinfo import ZoneInfo
import numpy as np
from scipy.interpolate import CubicSpline
warnings.filterwarnings('ignore')
W,step=sys.argv[1:3]; A,B=map(dt.date.fromisoformat,sys.argv[3:5]); HERE=os.path.dirname(os.path.abspath(__file__)); UTC=dt.timezone.utc
P=json.load(open(f'{HERE}/places.json')); N=len(P); LEADS=8; H=3600
NAMES={'ifs':'ecmwf_ifs','aifs':'ecmwf_aifs025_single','eu':'dwd_icon_eu_native','glo':'dwd_icon_global_native','d2':'dwd_icon_d2_native','uk2':'ukmo_uk_deterministic_2km','ukg':'ukmo_global_deterministic_10km','nor':'metno_nordic_pp','knmi':'knmi_harmonie_arome_netherlands','dmi':'dmi_harmonie_arome_europe','arp':'meteofrance_arpege_europe','aro':'meteofrance_arome_france_hd'}
BEST={'d2':['d2','eu','glo','ifs'],'eu':['eu','glo','ifs'],'uk2':['uk2','ukg','ifs'],'nor':['nor','ifs'],'knmi':['knmi','ifs'],'dmi':['dmi','ifs'],'aro':['aro','arp','ifs']}
stamp=lambda d,h=0:int(dt.datetime(d.year,d.month,d.day,h,tzinfo=UTC).timestamp())
# runs scored: 00 and 12 UTC from five days before the first day; two more before them fill the hours already over
RUNS=[stamp(A-dt.timedelta(5))+k*12*H for k in range(2*((B-A).days+6))]; ALL=[RUNS[0]-24*H,RUNS[0]-12*H]+RUNS
f_run=lambda m,r:f'{W}/runs/{m}_{r}.npz'

async def fetch():
    import s3fs,logging; from omfiles import OmFileReaderAsync as R
    logging.disable(50); os.makedirs(f'{W}/runs',exist_ok=True)
    fs=s3fs.S3FileSystem(anon=True,asynchronous=True,config_kwargs=dict(max_pool_connections=80,retries=dict(max_attempts=6)),default_block_size=2**16); await fs.set_session(); sem=asyncio.Semaphore(60)
    for r in ALL:
        t=dt.datetime.fromtimestamp(r,UTC)
        for m,name in NAMES.items():
            if os.path.exists(f_run(m,r)): continue
            b=f'openmeteo/data_run/{name}/{t:%Y/%m/%d/%H}00Z/'; ks=[k for k,p in enumerate(P) if m in p['cells']]
            try:
                vt=json.loads(await fs._cat_file(b+'meta.json'))['valid_times']; o=await R.from_fsspec(fs,b+'temperature_2m.om')
            except FileNotFoundError: print('missing',m,t,flush=True); continue
            h=np.array([(dt.datetime.strptime(v,'%Y-%m-%dT%H:%MZ').replace(tzinfo=UTC).timestamp()-r)/H for v in vt])[-o.shape[-1]:]; X=np.full((N,len(h)),np.nan,np.float32)
            async def one(k):
                j,i,_=P[k]['cells'][m]
                for a in range(5):
                    try:
                        async with sem: X[k]=(await o.read_array((slice(j,j+1),slice(i,i+1),slice(0,len(h))))).ravel()
                        return
                    except Exception as e: err=e; await asyncio.sleep(1+2*a)
                raise err
            await asyncio.gather(*[one(k) for k in ks]); np.savez_compressed(f_run(m,r)+'.tmp.npz',h=h,x=X); os.rename(f_run(m,r)+'.tmp.npz',f_run(m,r))
        print(t,flush=True)

def reports():
    os.makedirs(f'{W}/reports',exist_ok=True)
    for i in range(0,N,6):
        f=f'{W}/reports/{i}_{A}_{B}.csv'
        if os.path.exists(f): continue
        q=[('station',p['id']) for p in P[i:i+6]]+[('data','tmpc'),('sts',f'{A-dt.timedelta(2)}T00:00Z'),('ets',f'{B+dt.timedelta(2)}T00:00Z'),('tz','Etc/UTC'),('format','onlycomma'),('latlon','no'),('missing','empty')]
        for a in range(6):
            try: d=ur.urlopen('https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?'+up.urlencode(q),timeout=200).read(); open(f,'wb').write(d); break
            except OSError as e: time.sleep(8*(a+1))
        time.sleep(1)

def previous():
    os.makedirs(f'{W}/previous',exist_ok=True)
    for i in range(0,N,10):
        f=f'{W}/previous/{i}_{A}_{B}.json'
        if os.path.exists(f): continue
        q=dict(latitude=','.join(str(p['lat']) for p in P[i:i+10]),longitude=','.join(str(p['lon']) for p in P[i:i+10]),hourly=','.join(f'temperature_2m_previous_day{d}' for d in range(1,6)),start_date=str(A-dt.timedelta(1)),end_date=str(B+dt.timedelta(1)),timeformat='unixtime')
        for a in range(6):
            try: d=json.load(ur.urlopen('https://previous-runs-api.open-meteo.com/v1/forecast?'+up.urlencode(q,safe=','),timeout=60)); json.dump(d,open(f,'w')); break
            except ur.HTTPError as e: print(e.code,e.read()[:120]); sys.exit('refused: go on tomorrow') if e.code==429 else time.sleep(10)
            except OSError: time.sleep(5+5*a)
        time.sleep(4)

def measured():
    """[place][epoch hour] °C: of the reports within 35 minutes of the full hour the nearest, the later of two as near"""
    import csv,glob; O=[{} for _ in P]; ix={p['id']:k for k,p in enumerate(P)}
    for f in glob.glob(f'{W}/reports/*_{A}_{B}.csv'):
        for r in csv.DictReader(open(f)):
            if not r['tmpc']: continue
            t=dt.datetime.strptime(r['valid'],'%Y-%m-%d %H:%M').replace(tzinfo=UTC).timestamp(); h=round(t/H)*H; d=abs(t-h); v=float(r['tmpc']); o=O[ix[r['station']]]
            if d<=35*60 and -55<v<50 and (h not in o or d<=o[h][0]): o[h]=(d,v)
    return [{h:v for h,(d,v) in o.items()} for o in O]

_kept={}
def model(m,r):
    """temperatures at the places' own height, every hour from the run on: (places, 193); None without that run"""
    if (m,r) not in _kept:
        if len(_kept)>120: _kept.clear()
        X=None
        if os.path.exists(f_run(m,r)):
            z=np.load(f_run(m,r)); h=z['h']; X=np.full((N,193),np.nan); g=np.arange(193.)
            for k,p in enumerate(P):
                if m not in p['cells']: continue
                y=z['x'][k].astype(float); q=np.isfinite(y)
                if q.sum()<3: continue
                hh,y=h[q],y[q]; c=p['cells'][m][2]; e=0 if c<=-999 else (c-p['height'])*.0065; o=(g>=hh[0])&(g<=hh[-1]); X[k,o]=CubicSpline(hh,y)(g[o])+e
                one=np.isin(g,hh); X[k,one]=y[np.searchsorted(hh,g[one])]+e   # as given, where given
        _kept[(m,r)]=X
    return _kept[(m,r)]
def chain(names,r,k):
    """one after the other, each up to its end; None when one of them has no such run"""
    M=[model(m,r) for m in names]
    if any(x is None for x in M): return None
    o=M[0][k].copy()
    for x in M[1:]: q=~np.isfinite(o); o[q]=x[k][q]
    return o
def on(names,r,k,time):
    """values at `time`: this run's, and for hours before it the newest earlier run's"""
    o=np.full(len(time),np.nan)
    for back in(24,12,0):
        x=chain(names,r-back*H,k)
        if x is None:
            if back==0: return None
            continue
        i=((time-(r-back*H))//H).astype(int); q=(i>=0)&(i<193); q[q]&=np.isfinite(x[i[q]]); o[q]=x[i[q]]
    return o

SH=[(36,.65,.2,.15),(60,.45,.35,.2),(84,.4,.45,.15),(108,.4,.45,.15),(132,.25,.5,.25),(156,.25,.5,.25),(180,0,.75,.25)]
UK_ADD=[.68,.71,.77,.87,.87,1.01,1.0,1.08]
def uk_blend(ic,ai,if_,ahead):
    s=np.array([np.interp(ahead,[a[0] for a in SH],[a[k] for a in SH]) for k in(1,2,3)]); X=np.stack([ic,ai,if_]); q=np.isfinite(X); return np.where(q.sum(0)>=2,np.nansum(np.where(q,X,0)*s,0)/np.maximum((s*q).sum(0),1e-9),np.nan)

def rng(a,b,day):
    """gain of a over b in %, with 95 % by days in blocks of three"""
    day=np.asarray(day);a=np.asarray(a);b=np.asarray(b); D=np.unique(day); sa=np.array([a[day==d].sum() for d in D]);sb=np.array([b[day==d].sum() for d in D]); n=len(D)
    if n<4: return 100*(1-sa.sum()/sb.sum()),np.nan,np.nan,n
    g=np.random.default_rng(0); ix=(g.integers(0,n-2,(2000,int(np.ceil(n/3))))[...,None]+np.arange(3)).reshape(2000,-1)[:,:n]; x=100*(1-sa[ix].sum(1)/sb[ix].sum(1)); return 100*(1-sa.sum()/sb.sum()),*np.percentile(x,[2.5,97.5]),n

def score():
    O=measured(); cases=f'{W}/cases.jsonl'; done=f'{W}/mixed.jsonl'; meta={}; skipped=0; prev={}
    import glob
    for f in glob.glob(f'{W}/previous/*_{A}_{B}.json'):
        d=json.load(open(f)); i=int(os.path.basename(f).split('_')[0])
        for k,x in enumerate(d if isinstance(d,list) else [d]):
            t=np.array(x['hourly']['time']); prev[i+k]={D:dict(zip(t,x['hourly'][f'temperature_2m_previous_day{D}'])) for D in range(1,6)}
    J=lambda a:[None if not np.isfinite(v) else round(float(v),3) for v in a]
    with open(cases,'w') as out:
        for r in RUNS:
            now=r+8*H
            for k,p in enumerate(P):
                z=ZoneInfo(p['tz']); today=dt.datetime.fromtimestamp(now,z).date(); days=[int(dt.datetime.combine(today+dt.timedelta(D),dt.time(),z).timestamp()) for D in range(LEADS+1)]; time_=np.arange(days[0],days[LEADS],H)
                best=on(BEST[p['best']],r,k,time_)
                S=[on(x,r,k,time_) for x in((['d2','eu','glo'] if 'd2' in p['cells'] else ['eu','glo']),['aifs'],['ifs'])]
                if best is None: skipped+=1; continue
                S=[np.full(len(time_),np.nan) if x is None else x for x in S]; key=f'{r}:{k}'
                meta[key]=(r,k,today,days,time_,best,S)
                if p['best']!='uk2': out.write(json.dumps(dict(key=key,now=now,elevation=p['height'],time=time_.tolist(),days=days[:LEADS],best=J(best),icon=J(S[0]),aifs=J(S[1]),ifs=J(S[2])))+'\n')
    subprocess.run(['node',os.environ['MIX_JS'],cases,done],check=True)
    mixed={d['key']:d for d in map(json.loads,open(done))}
    E=[]; HR=[]; U=[]; full=set()     # rows: kind, lead, target day, place, error of best match, of the mix, measured, best, mix
    for key,(r,k,today,days,time_,best,S) in meta.items():
        p=P[k]; o=np.array([O[k].get(int(t),np.nan) for t in time_]); m=mixed.get(key); now=r+8*H
        if m: mt=np.array([np.nan if v is None else v for v in m['temp']],float)
        else: ub=uk_blend(*S,(time_-now)/H)
        for D in range(LEADS):
            day=today+dt.timedelta(D)
            if not A<=day<=B: continue
            q=(time_>=days[D])&(time_<days[D+1]); x=o[q]
            if np.isfinite(x).sum()<.9*q.sum() or not np.isfinite(best[q]).all(): continue
            n=(day-A).days
            for kind,i,f in(('high',0,np.nanmax),('low',1,np.nanmin)):
                y=f(x); b=f(best[q])
                if m:
                    v=m[kind][1][D]; pr=None
                    if k in prev and 1<=D<=5:
                        w=[prev[k][D].get(int(t)) for t in time_[q]]; pr=None if any(a is None for a in w) else abs(f(np.array(w,float))-y)
                    E.append((kind,D,n,k,abs(b-y),abs(v-y),y,b,v,pr)); full.add((n,k))
                elif kind=='high' and np.isfinite(ub[q]).all(): U.append((D,n,abs(b-y),abs(f(ub[q])+UK_ADD[D]-y)))
            if m:
                g=q&(time_>now)&np.isfinite(o)&np.isfinite(mt)
                if g.any(): HR.append((D,n,np.abs(best[g]-o[g]).sum(),np.abs(mt[g]-o[g]).sum(),g.sum()))
    per={n:len({k for a,k in full if a==n}) for n in range((B-A).days+1)}; good=[n for n in per if per[n]>=150]; often=[k for k in {k for _,k in full} if sum((n,k) in full for n in good)>=.7*len(good)]
    print(f'days {A} to {B}: {len(good)} of {len(per)} count (150 places or more); places reporting on 70 % of them or more: {len(often)}; forecasts left out for want of a run: {skipped}')
    G=set(good); E=[e for e in E if e[2] in G]; HR=[e for e in HR if e[1] in G]; U=[e for e in U if e[1] in G]; res={}
    T=lambda rows,a,b,d:rng([e[a] for e in rows],[e[b] for e in rows],[e[d] for e in rows]); show=lambda g:f'{g[0]:5.1f} % ({g[1]:.1f} to {g[2]:.1f})'
    for kind in('high','low'):
        for D in range(LEADS):
            R=[e for e in E if e[0]==kind and e[1]==D]
            if R: g=res[(kind,D)]=T(R,5,4,2); print(f'{kind} day {D}: best match {np.mean([e[4] for e in R]):.3f}, mix {np.mean([e[5] for e in R]):.3f}, smaller by {show(g)}, n {len(R)}')
    R=[e for e in HR if 1<=e[0]<=5]; g=res['hours']=T(R,3,2,1); print(f'hours, days 1 to 5: best match {sum(e[2] for e in R)/sum(e[4] for e in R):.3f}, smaller by {show(g)}')
    for reg in sorted({p['region'] for p in P if p['best']!='uk2'}):
        for kind in('high','low'):
            R=[e for e in E if e[0]==kind and 1<=e[1]<=5 and P[e[3]]['region']==reg]
            if R: g=res[(reg,kind)]=T(R,5,4,2); print(f'{reg}, {kind}, days 1 to 5: {show(g)}')
    R=[e for e in E if e[0]=='high' and e[1]<=2 and 500<=P[e[3]]['height']<750]
    if R: g=res['500-750']=T(R,5,4,2); print(f'500 to 750 m, highs of today to day 2: {show(g)}')
    R=[e for e in E if e[0]=='low' and e[1]==1]; c=lambda i:sum(e[6]<=0 and e[i]<=0 for e in R)/max(1,sum(e[6]<=0 or e[i]<=0 for e in R)); res['frost']=(c(7),c(8)); print('frost tomorrow, score: best match %.3f, mix %.3f'%res['frost'])
    ok={1:all(res[(k,D)][1]>0 for k in('high','low') for D in range(2,6)),2:all(res[(k,1)][0]>=3 and res[(k,1)][1]>0 for k in('high','low')),3:all(res[(k,0)][0]>=-1 for k in('high','low')),4:res['hours'][1]>0,5:all(v[0]>=-2 for q,v in res.items() if isinstance(q,tuple) and isinstance(q[1],str)),6:res['frost'][1]>=res['frost'][0]}
    print('pass mark:',{a:('yes' if b else 'NO') for a,b in ok.items()})
    R=[e for e in E if e[9] is not None]
    if R:
        print('second count, against the live service\'s own past forecasts (same places and days):')
        for kind in('high','low'):
            for D in range(1,6): Q=[e for e in R if e[0]==kind and e[1]==D]; print(f'{kind} day {D}: live {np.mean([e[9] for e in Q]):.3f}, rebuilt {np.mean([e[4] for e in Q]):.3f}, mix {np.mean([e[5] for e in Q]):.3f}, smaller than live by {show(T(Q,5,9,2))}, n {len(Q)}')
        live={(k,D):T([e for e in R if e[0]==k and e[1]==D],5,9,2)[0] for k in('high','low') for D in range(1,6)}; off={(k,D):100*(sum(e[4] for e in R if e[0]==k and e[1]==D)/sum(e[9] for e in R if e[0]==k and e[1]==D)-1) for k in('high','low') for D in range(2,6)}
        print('second count: days 2 to 5',('better' if all(live[(k,D)]>0 for k in('high','low') for D in range(2,6)) else 'NOT better on '+str([q for q,v in live.items() if q[1]>1 and v<=0])),'| tomorrow',('better' if min(live[('high',1)],live[('low',1)])>0 else 'NOT better'),'| rebuilt best match off from the live one by',{f'{k} {D}':f'{v:+.1f} %' for (k,D),v in off.items()},'| days',len({e[2] for e in R}))
    for D in range(0,6):
        R=[e for e in U if e[0]==D]
        if R: print(f'UK and Ireland, highs, day {D}: {show(T(R,3,2,1))}, n {len(R)}')
if step=='fetch': asyncio.run(fetch())
else: {'reports':reports,'previous':previous,'score':score}[step]()
