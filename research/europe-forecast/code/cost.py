# one run of the four-model Europe mix as a small server would do it: fetch, unpack, keep Europe only, weigh, write
import sys,time,json,os,resource,urllib.request as u,numpy as np,eccodes as ec,bz2,re,datetime as dt
from concurrent.futures import ThreadPoolExecutor as T
G='https://storage.googleapis.com/ecmwf-open-data/'; day=sys.argv[1]; out=sys.argv[2]; os.makedirs(out,exist_ok=True)
LA=slice(72,229); LO0,LO1=-25.,42.   # 72N..33N on 0.25 deg
stat={}
def get(x,a=None,b=None):
    for k in range(6):
        try: return u.urlopen(u.Request(x,headers={'Range':f'bytes={a}-{b}'} if a is not None else {}),timeout=60).read()
        except Exception as e:
            if getattr(e,'code',0)==404: raise
            err=e; time.sleep(1+2*k)
    raise err
def dec(b):
    h=ec.codes_new_from_message(b); nj,ni=ec.codes_get(h,'Nj'),ec.codes_get(h,'Ni'); v=ec.codes_get_values(h).reshape(nj,ni).astype(np.float32); f=ec.codes_get(h,'longitudeOfFirstGridPointInDegrees'); ec.codes_release(h); return v,f
def ecm(kind,steps,P):
    n=[0]; t0=time.time()
    def one(h):
        b=f'{G}{day}/00z/{kind}/0p25/oper/{day}000000-{h}h-oper-fc'; ix=[json.loads(l) for l in get(b+'.index').decode().splitlines()]
        for e in ix:
            if e['levtype']=='sfc' and e['param'] in P:
                m=get(b+'.grib2',e['_offset'],e['_offset']+e['_length']-1); n[0]+=len(m); v,f=dec(m); c=int(round((LO0-f)%360/.25)); v=v[LA,c:c+269]; np.save(f'{out}/{kind}_{e["param"]}_{h:03d}.npy',v.astype(np.float16) if e['param']!='tp' else v)
    with T(4) as ex: list(ex.map(one,steps))
    stat[kind]=(round(n[0]/1e6),round(time.time()-t0,1)); print(kind,'MB',stat[kind][0],'s',stat[kind][1],flush=True)
def icon(model,share=1,VV=('T_2M','TD_2M','U_10M','V_10M','VMAX_10M','TOT_PREC','CLCT')):
    run=f'{day[:4]}-{day[4:6]}-{day[6:]}T12%3A00'; n=[0]; t0=time.time(); J=[]
    H=list(range(0,79))+list(range(81,(121 if model=='icon-eu' else 181),3))
    for v in VV: J+=[(v,f'https://opendata.dwd.de/weather/nwp/v1/m/{model}/p/{v}/r/{run}/s/PT{h:03d}H00M.grib2') for h in H if not(h==0 and v=='VMAX_10M')][::share]
    ix=np.load('w/remap_eu.npy') if model=='icon-eu' else np.load('w/remap_glo.npy')
    def one(j):
        v,x=j; m=get(x); n[0]+=len(m); h=ec.codes_new_from_message(m); a=ec.codes_get_values(h).astype(np.float32); ec.codes_release(h); np.save(f'{out}/{model}_{v}_{x[-15:-6]}.npy',a[ix].astype(np.float16) if v!='TOT_PREC' else a[ix])
    with T(4) as ex: list(ex.map(one,J))
    stat[model]=(round(n[0]/1e6),round(time.time()-t0,1)); print(model,'files',len(J),'(every',share,') MB',stat[model][0],'s',stat[model][1],flush=True)
P=['2t','2d','10u','10v','tp','tcc','10fg']
if len(sys.argv)<4: ecm('ifs',list(range(0,145,3))+list(range(150,193,6)),P); ecm('aifs-single',range(0,193,6),P)

print('disk MB',sum(os.path.getsize(f'{out}/{f}') for f in os.listdir(out))//10**6,'peak memory MB',resource.getrusage(resource.RUSAGE_SELF).ru_maxrss//1024,'cpu s',round(sum(resource.getrusage(resource.RUSAGE_SELF)[:2]),0))
