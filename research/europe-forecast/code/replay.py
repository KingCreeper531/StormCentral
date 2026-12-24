# real past cases through the app's own code (choosing days only), then scored
import sys; sys.path.insert(0,'scr')
import numpy as np,json,os
h=dict(np.load('w/hourly.npz')); M=json.load(open('w/meta.json')); rec=np.array(M['rec']); el=M['el']; F=h['F_t']; O=h['O_t']; LD=h['LD']; LH=h['LH']; ic=F[:,5].copy()
for m in(3,4): q=~np.isfinite(ic); ic[q]=F[:,m][q]
if sys.argv[1]=='dump':
    f=open('w/replay.jsonl','w'); n=0; J=lambda a:[None if not np.isfinite(v) else round(float(v),2) for v in a]
    for r in range(0,50,3):
        for k in np.where(rec!='uk2')[0]:
            if np.isfinite(F[r,0,k]).sum()<150 or np.isfinite(O[r,k]).sum()<20: continue
            f.write(json.dumps(dict(r=r,k=int(k),el=el[k],off=int(LH[r,k,0]),ld=LD[r,k].tolist(),best=J(F[r,0,k]),icon=J(ic[r,k]),aifs=J(F[r,2,k]),ifs=J(F[r,1,k])))+'\n'); n+=1
    print(n)
else:
    e={v:[[[],[]] for _ in range(8)] for v in('hi','lo')}; hh=[[],[]]
    for l in open('w/replay_out.jsonl'):
        d=json.loads(l); r,k=d['r'],d['k']; o=O[r,k]
        for D in range(8):
            if r+D>49: continue
            m=LD[r,k]==D; q=o[m]; 
            if np.isfinite(q).sum()<.9*m.sum() or d['hi'][D] is None or d['bhi'][D] is None: continue
            if not np.isfinite(F[r,0,k][m]).all(): continue
            for v,t in(('hi',np.nanmax(q)),('lo',np.nanmin(q))): e[v][D][0].append(abs(d[v][D]-t)); e[v][D][1].append(abs(d['b'+v][D]-t))
        a=np.array(d['t'],float)[:193]; j=np.arange(0,49-r+1)*24; w=np.arange(193)<min(193,(50-r)*24); hh[0].append(np.where(w,np.abs(a-o),np.nan)); hh[1].append(np.where(w,np.abs(F[r,0,k]-o),np.nan))
    for v in e: print(v,' '.join(f'D{D} {np.mean(e[v][D][1]):.2f}->{np.mean(e[v][D][0]):.2f} ({100*(1-np.mean(e[v][D][0])/np.mean(e[v][D][1])):.0f}%, n {len(e[v][D][0])})' for D in range(8) if e[v][D][0]))
    a,b=np.array(hh[0]),np.array(hh[1]); q=np.isfinite(a)&np.isfinite(b); a[~q]=np.nan;b[~q]=np.nan
    print('hours',' '.join(f'{x}-{y}h {np.nanmean(b[:,x:y]):.2f}->{np.nanmean(a[:,x:y]):.2f}' for x,y in((1,3),(3,6),(6,12),(12,24),(24,48),(48,72),(72,120),(120,168))))
