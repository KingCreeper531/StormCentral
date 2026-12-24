import sys; sys.path.insert(0,'scr')
from browser import *
g=dict(np.load('w/engine.npz')); h=dict(np.load('w/hourly.npz')); B=h['F_t'][:,0][:,:,::3]; O=h['O_t'][:,:,::3]; HB=g['hb']; uk=rec=='uk2'
print('hourly temperature, choosing days: error by share of best match'); 
for lo_,hi_ in((0,6),(6,12),(12,24),(24,48),(48,72),(72,96),(96,144),(144,168),(168,193)):
    ix=[i for i in range(65) if lo_<=i*3<hi_]; e={}
    for b in(0,.1,.2,.3,.4,.5,1):
        t=[]
        for i in ix:
            r=np.arange(0,50-(i*3)//24); d=np.abs(b*B[r][:,~uk,i]+(1-b)*HB[r][:,~uk,i]-O[r][:,~uk,i]); t.append(np.nanmean(d))
        e[b]=round(float(np.mean(t)),3)
    print(lo_,hi_,e)
print('UK and Ireland: blend alone (no Met Office data)'); CU={}
for v in('hi','lo'):
    for D in range(8):
        x=np.concatenate([g['a_'+v][:50-D,uk,D].ravel(),g['s_'+v][:232,uk,D].ravel()]); y=np.concatenate([a['O_'+v][:50-D,uk,D].ravel(),s['O_'+v][:232,uk,D].ravel()]); q=np.isfinite(x)&np.isfinite(y)
        ses=np.r_[np.full((50-D)*uk.sum(),0),np.full(232*uk.sum(),1)]; add={k:round(float(np.mean((y-x)[q&(ses==k)])),2) for k in(0,1)}; c=float(np.median((y-x)[q])); CU[f'{v}{D}']=round(c,3)
        # check in autumn with a constant from February to October only
        c1=float(np.median((y-x)[q&(ses==1)])); r=np.arange(0,50-D); p=g['a_'+v][r][:,uk,D]+c1; bb=a['F_'+v][r,0][:,uk,D]; o=a['O_'+v][r][:,uk,D]; sc=score(p,bb,o,True); sc0=score(p-c1,bb,o,True); print(v,D,'add autumn/rest',add,'const',round(c,2),f'| autumn gain with constant from the other months {sc[2]:.0f}({sc[3]:.0f},{sc[4]:.0f}), without {sc0[2]:.0f}')
print(json.dumps(CU))
hu=np.nanmean(np.abs(HB[:49][:,uk,8:16]-O[:49][:,uk,8:16])),np.nanmean(np.abs(B[:49][:,uk,8:16]-O[:49][:,uk,8:16])); print('UK hourly day 1 blend/best',hu)
