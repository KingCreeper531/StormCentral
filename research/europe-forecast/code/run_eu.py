"""One run of the Europe mix: one command, one file. Model by model and field by field; only the running sum is kept.
usage: run_eu.py YYYYMMDD out.bin [icon source: om]"""
import sys,os,json,time,zlib,struct,resource,datetime as dt,urllib.request as u
import numpy as np,eccodes as ec
from concurrent.futures import ThreadPoolExecutor as T
day,dst=sys.argv[1:3]; G='https://storage.googleapis.com/ecmwf-open-data/'
la=np.arange(72,32.99,-.125); lo=np.arange(-25,42.01,.125); NH=193; SH=(NH,len(la),len(lo))
SHARE=np.array([[.65,.2,.15]]*2+[[.45,.35,.2]]+[[.4,.45,.15]]*2+[[.25,.5,.25]]*2+[[0,.75,.25]]*2)[np.minimum(np.arange(NH)//24,8)].astype(np.float32)
J=np.round((90-la)/.25).astype(int); I=np.round(((lo+180)%360)/.25).astype(int)%1440; IX=(J[:,None]*1440+I).astype(np.int32)
F=[('t','2t','temperature_2m',10),('d','2d','relative_humidity_2m',10),('u','10u','wind_u_component_10m',10),('v','10v','wind_v_component_10m',10),('g','10fg','wind_gusts_10m',10),('p','tp','precipitation',100),('c','tcc','cloud_cover',10)]
got=[0]; peak=lambda:resource.getrusage(resource.RUSAGE_SELF).ru_maxrss//1024
def get(x,a=None,b=None):
    for k in range(6):
        try: r=u.urlopen(u.Request(x,headers={'Range':f'bytes={a}-{b}'} if a is not None else {}),timeout=60).read(); got[0]+=len(r); return r
        except Exception as e:
            if getattr(e,'code',0)==404: raise
            err=e; time.sleep(1+2*k)
    raise err
class Sum:
    """hours between two steps are filled as the steps come in"""
    def __init__(s): s.s=np.zeros(SH,np.float32); s.w=np.zeros(NH,np.float32)
    def start(s,m,rate): s.m,s.rate,s.h,s.a=m,rate,None,None
    def step(s,h,a):
        if s.h is None: hs=[h] if not s.rate else []
        else: hs=range(s.h+1,h+1)
        for x in hs:
            if x>=NH: break
            w=SHARE[x,s.m]
            if s.rate: s.s[x]+=w*a/(h-s.h)
            else: k=1. if s.h is None else (x-s.h)/(h-s.h); s.s[x]+=w*k*a; s.s[x]+=w*(1-k)*s.a if k<1 else 0
            s.w[x]+=w
        s.h,s.a=h,a
def ecmwf(S,m,kind,steps,index,param,rate):
    def msg(h):
        e=index[h].get(param); return h,(get(f'{G}{day}/00z/{kind}/0p25/oper/{day}000000-{h}h-oper-fc.grib2',*e) if e else None)
    S.start(m,rate); last=None
    with T(3) as ex:
        for k in range(0,len(steps),3):
            for h,b in ex.map(msg,steps[k:k+3]):
                if b is None: 
                    if rate and h==0: S.step(0,np.zeros(SH[1:],np.float32)); last=S.a
                    continue
                g=ec.codes_new_from_message(b); a=ec.codes_get_values(g).astype(np.float32)[IX]; ec.codes_release(g)
                if param in('2t','2d'): a-=273.15
                if param=='tcc' and a.max()<=1.01: a*=100
                if rate: a=a*(1000 if kind=='ifs' and a.max()<5 else 1); S.step(h,np.maximum(a-(last if last is not None else 0),0)); last=a
                else: S.step(h,a)
def icon(S,var,name):
    from omfiles import OmFileReader as R
    f=f'{dst}.om'; ix=np.load('w/remap_eu.npy'); b=f'https://openmeteo.s3.amazonaws.com/data_run/dwd_icon_eu_native/{day[:4]}/{day[4:6]}/{day[6:]}/0000Z/'
    for k in range(5):
        try:
            with u.urlopen(b+name+'.om',timeout=60) as r,open(f,'wb') as o:
                while c:=r.read(1<<20): o.write(c); got[0]+=len(c)
            break
        except OSError: time.sleep(2)
    r=R(f); n=r.shape[-1]; hs=np.r_[np.arange(79),np.arange(81,121,3)][-n:]; S.start(0,var=='p'); 
    if var=='p': S.step(0,np.zeros(SH[1:],np.float32))
    # a dozen steps at a time
    for k in range(0,n,8):
        A=np.asarray(r[0,:,k:min(n,k+8)]).reshape(-1,min(n,k+8)-k)
        for q in range(A.shape[1]):
            if hs[k+q]==0 and var=='p': continue
            a=A[:,q][ix]; S.step(int(hs[k+q]),a)
        del A
    os.remove(f)
t0=time.time(); st={'ifs':list(range(0,145,3))+list(range(150,193,6)),'aifs-single':list(range(0,193,6))}; IDX={}
for kind in st:
    def one(h,kind=kind): return h,{e['param']:(e['_offset'],e['_offset']+e['_length']-1) for e in map(json.loads,get(f'{G}{day}/00z/{kind}/0p25/oper/{day}000000-{h}h-oper-fc.index').decode().splitlines()) if e['levtype']=='sfc'}
    with T(3) as ex: IDX[kind]=dict(ex.map(one,st[kind]))
head=[]
with open(dst+'.new','wb') as o:
    for v,p,n,scale in F:
        S=Sum()
        if v!='d': icon(S,v,n)
        ecmwf(S,1,'aifs-single',st['aifs-single'],IDX['aifs-single'],p,v=='p'); ecmwf(S,2,'ifs',st['ifs'],IDX['ifs'],p,v=='p')
        S.s/=np.maximum(S.w,1e-6)[:,None,None]; z=zlib.compressobj(1); a=o.tell()
        for x in range(NH): o.write(z.compress(np.round(S.s[x]*scale).astype(np.int16).tobytes()))
        o.write(z.flush()); head.append((v,a,o.tell()-a,scale)); print(v,'s',round(time.time()-t0),'peak MB',peak(),'range',round(float(S.s.min()),1),round(float(S.s.max()),1),flush=True); del S
    h=json.dumps(dict(run=day+'00',made=int(time.time()),shape=SH,fields=head)).encode(); o.write(h+struct.pack('<I',len(h)))
os.replace(dst+'.new',dst); print('MB down',got[0]//10**6,'file MB',os.path.getsize(dst)//10**6,'s',round(time.time()-t0),'peak MB',peak(),'cpu s',round(sum(resource.getrusage(resource.RUSAGE_SELF)[:2])))
