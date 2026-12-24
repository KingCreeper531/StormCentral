# IFS 0.25 deg, ECMWF open data on AWS: single messages by byte range -> station points
import sys,os,json,datetime as dt,numpy as np,urllib.request as u,time,eccodes as ec
from concurrent.futures import ThreadPoolExecutor as T
B='https://storage.googleapis.com/ecmwf-open-data/'; st=json.load(open('w/sel.json'))
J=np.array([round((90-s['lat'])/.25) for s in st]); I=np.array([round(((s['lon']+180)%360)/.25)%1440 for s in st]); IX=J*1440+I
P=['2t','10u','10v','tp','tcc','10fg','mx2t3','mn2t3','mx2t6','mn2t6']; H=list(range(0,145,3))+list(range(150,193,6))
def get(url,a=None,b=None):
    for k in range(6):
        try: return u.urlopen(u.Request(url,headers={'Range':f'bytes={a}-{b}'} if a is not None else {}),timeout=60).read()
        except Exception as e:
            if getattr(e,'code',0)==404: raise
            time.sleep(1+2*k); err=e
    raise err
def step(d,h):
    b=f'{B}{d:%Y%m%d}/00z/ifs/0p25/oper/{d:%Y%m%d}000000-{h}h-oper-fc'; o={}
    for l in get(b+'.index').decode().splitlines():
        e=json.loads(l)
        if e['levtype']=='sfc' and e['param'] in P:
            g=ec.codes_new_from_message(get(b+'.grib2',e['_offset'],e['_offset']+e['_length']-1)); 
            assert ec.codes_get(g,'longitudeOfFirstGridPointInDegrees') in(180.,-180.); o[e['param']]=ec.codes_get_values(g)[IX]; ec.codes_release(g)
    return h,o
a,b,s=dt.date.fromisoformat(sys.argv[1]),dt.date.fromisoformat(sys.argv[2]),int(sys.argv[3]); os.makedirs('w/dyn',exist_ok=True)
while a<b:
    f=f'w/dyn/ifs_{a:%Y%m%d}.npz'
    if not os.path.exists(f):
        t0=time.time()
        try:
            with T(10) as ex: R=dict(ex.map(lambda h:step(a,h),H))
            o={p:np.full((len(st),len(H)),np.nan,np.float32) for p in P}
            for k,h in enumerate(H):
                for p,v in R[h].items(): o[p][:,k]=v
            np.savez_compressed(f+'.tmp.npz',h=np.array(H,float),**o); os.rename(f+'.tmp.npz',f); print(a,round(time.time()-t0,1),flush=True)
        except Exception as e: print('ERR',a,repr(e)[:150],flush=True)
    a+=dt.timedelta(s)
