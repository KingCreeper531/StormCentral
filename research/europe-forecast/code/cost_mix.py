# the mixing itself: 3 models, 7 fields, hours 0-192, 0.125 deg over Europe, one field at a time
import numpy as np,time,resource,re,glob,zlib,os
out='w/cost'; t0=time.time(); la=np.arange(72,32.99,-.125); lo=np.arange(-25,42.01,.125); H=np.arange(193); tot=0
j=np.clip(np.round((72-la)/.25).astype(int),0,156); i=np.clip(np.round((lo+25)/.25).astype(int),0,268)
def load(files,hr,grid):
    o=np.argsort(hr); hr=np.array(hr)[o]; A=np.stack([np.load(files[k]).astype(np.float32) for k in o]); 
    if grid: A=A[:,j][:,:,i]
    R=np.full((193,)+A.shape[1:],np.nan,np.float32); k=np.clip(np.searchsorted(hr,H,'right')-1,0,len(hr)-2); w=((H-hr[k])/(hr[k+1]-hr[k]))[:,None,None].astype(np.float32); q=(H<=hr[-1])&(H>=hr[0])
    R[q]=(A[k[q]]*(1-w[q])+A[k[q]+1]*w[q]); return R
os.makedirs('w/costout',exist_ok=True)
for v,ic in(('2t','T_2M'),('2d','TD_2M'),('10u','U_10M'),('10v','V_10M'),('10fg','VMAX_10M'),('tp','TOT_PREC'),('tcc','CLCT')):
    S=np.zeros((193,313,537),np.float32); W=np.zeros(193,np.float32)
    for m,w in(('ifs',.3),('aifs-single',.4),('icon-eu',.3)):
        if m=='icon-eu': f=glob.glob(f'{out}/icon-eu_{ic}_*'); h=[int(re.search(r'PT(\d+)H',x)[1]) for x in f]
        else: f=glob.glob(f'{out}/{m}_{v}_*'); h=[int(x[-7:-4]) for x in f]
        if len(f)<3: continue
        R=load(f,h,m!='icon-eu'); ok=np.isfinite(R[:,0,0]); S[ok]+=w*R[ok]; W[ok]+=w; del R
    S/=np.maximum(W,1e-6)[:,None,None]; b=zlib.compress(np.round(S*10).astype(np.int16).tobytes(),1); open(f'w/costout/{v}','wb').write(b); tot+=len(b)
print('mix s',round(time.time()-t0,1),'peak MB',resource.getrusage(resource.RUSAGE_SELF).ru_maxrss//1024,'answer files MB',tot//10**6)
