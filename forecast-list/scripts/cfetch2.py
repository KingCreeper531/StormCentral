"""The 00 UTC run of every model on every 3rd day at every place: data/models/ca/f/MODEL_DATE.npz (t, p, u, v or s: place x step; h: hours after the run). Restartable."""
import sys,os,json,datetime as dt,numpy as np,fsspec,concurrent.futures as cf,time
from omfiles import OmFileReader
FS=fsspec.filesystem('s3',anon=True)
Z=np.load('data/models/ca/pick.npz'); os.makedirs('data/models/ca/f',exist_ok=True)
M=[k[:-2] for k in Z.files if k.endswith('_i') and not k.startswith(('meteofrance_arpege_europe','dwd_icon_eu','cma','ncep_aigfs','ncep_hgefs'))]
DAYS=[dt.date(2026,9,27)+dt.timedelta(3*i) for i in range(30)]
SHAPE={}
def one(m,d):
    o=f'data/models/ca/f/{m}_{d}.npz'
    if os.path.exists(o): return
    b=f'openmeteo/data_run/{m}/{d:%Y/%m/%d}/0000Z'
    try: meta=json.loads(FS.cat(b+'/meta.json'))
    except FileNotFoundError: np.savez(o,none=1); return 'none'
    h=[(dt.datetime.strptime(x,'%Y-%m-%dT%H:%MZ')-dt.datetime(d.year,d.month,d.day)).total_seconds()/3600 for x in meta['valid_times']]
    ok=Z[m+'_d']<40; out={'h':np.array(h)}
    have={x.split('/')[-1][:-3] for x in FS.ls(b) if x.endswith('.om')}
    for n,v in (('t','temperature_2m'),('p','precipitation'),('u','wind_u_component_10m'),('v','wind_v_component_10m'),('s','wind_speed_10m')):
        if v not in have: continue
        r=OmFileReader.from_fsspec(FS,f'{b}/{v}.om'); nx=r.shape[1]; a=np.full((len(ok),r.shape[2]),np.nan,'f4')
        def f(i):
            y,x=divmod(int(Z[m+'_i'][i]),nx)
            for k in range(4):
                try: a[i]=r[y:y+1,x:x+1,:].ravel(); return
                except Exception as e:
                    if k==3: raise
                    time.sleep(1)
        with cf.ThreadPoolExecutor(16) as ex: list(ex.map(f,np.flatnonzero(ok)))
        out[n]=a
    np.savez_compressed(o+'.tmp.npz',**out); os.rename(o+'.tmp.npz',o); return sorted(out)
if __name__=='__main__':
    k,n=int(sys.argv[1]),int(sys.argv[2]); jobs=[(m,d) for d in DAYS for m in M]
    for m,d in jobs[k::n]:
        t=time.time()
        try: s=one(m,d)
        except Exception as e: s='FAILED '+repr(e)[:150]
        if s: print(m,d,s,round(time.time()-t,1),flush=True)
