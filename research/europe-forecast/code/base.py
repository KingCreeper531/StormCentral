import numpy as np,sys
sys.path.insert(0,'scr')
from mix import *
z=np.load('w/daily.npz'); src=list(z['src']); av=z['avail']; last=int(sys.argv[1]) if len(sys.argv)>1 else 49
runs=[r for r in av if r<=last]
for v,nm in(('hi','High'),('lo','Low'),('wx','Max wind')):
    F=z['F_'+v];O=z['O_'+v]
    print(nm,'mean abs error by day, runs',runs[0],'-',runs[-1])
    for D in range(8):
        r=[x for x in runs if x+D<=last]
        if not r: continue
        o=O[r][:,:,D]; b=F[r][:,0,:,D]; l=[]
        l.append(f'best {np.nanmean(np.abs(b-o)):.2f} (bias {np.nanmean(b-o):+.2f})')
        for i,s in enumerate(src[1:],1):
            f=F[r][:,i,:,D]; q=np.isfinite(f)&np.isfinite(o)&np.isfinite(b)
            if q.sum()>50: l.append(f'{s} {np.abs(f-o)[q].mean():.2f}/{np.abs(b-o)[q].mean():.2f}')
        gl=[src.index(s) for s in('ifs','aifs','glo','ukg','gem','gfs') ]; e=np.nanmean(F[r][:,:,:,D][:,gl],1); l.append(f'plain mean {np.nanmean(np.abs(e-o)):.2f}'); print(' D',D,' '.join(l))
