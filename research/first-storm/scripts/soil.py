"""HRRR's soil moisture of the open days in one file, and how much its map resembles other days. usage: soil.py"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *; from days import build
import datetime as dt
D=[(r[0],r[1]) for r in build() if r[2]=='open']; n=len(D)
A=np.lib.format.open_memmap(RAW+'/soil_open.npy','w+',np.float16,(n,NY,NX))
for q,(d,b) in enumerate(D):
    z=np.load(f'{RAW}/open/hrrr_{d}.npz'); A[q]=z['f0_MSTAV_0'] if 'f0_MSTAV_0' in z.files else np.nan
A.flush()
H,land=static(); good=nd.uniform_filter(land.astype(np.float32),5)>.99; good[:,LON<WEST]=False
hp=lambda v:(lambda w:(v-nd.gaussian_filter(v,18)/np.maximum(w,.05))[good])(nd.gaussian_filter(np.ones_like(v),18))
def m(q): v=np.nan_to_num(A[q].astype(np.float32)); return np.where(land,v,50)
print('missing',int(np.isnan(A[:,250,480]).sum()),'on land percentiles',np.nanpercentile(A[::30][:,good].astype(np.float32),[5,25,50,75,95]))
idx={d:q for q,(d,_) in enumerate(D)}; rng=np.random.default_rng(0)
def cor(lag=0,yr=0,k=40):
    o=[]
    for d,q in idx.items():
        e=dt.datetime.strptime(d,'%Y%m%d')+dt.timedelta(lag); e=f'{e.year+yr}{e.month:02d}{e.day:02d}'
        if e in idx: o.append((q,idx[e]))
    o=[o[i] for i in rng.choice(len(o),min(k,len(o)),False)]; a=[np.corrcoef(hp(m(p)),hp(m(q)))[0,1] for p,q in o]; return len(o),round(float(np.mean(a)),2)
for l in (1,2,3,5,7,10,14,21): print('same places, days apart',l,cor(l),flush=True)
for y in (1,2): print('same date, years apart',y,cor(0,y),flush=True)
# how much of the wet soil is yesterday's rain
o=[]
for d,q in list(idx.items())[::15]:
    r=cached(d)
    if r is not None: o.append(np.corrcoef(hp(m(q)),hp(np.log1p(r[2].astype(np.float32))))[0,1])
print("soil this morning against yesterday's rain",round(float(np.mean(o)),2))
