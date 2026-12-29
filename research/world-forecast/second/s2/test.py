# The test of the second recipe (RULE.md, RECIPE.md). test.py FIRST LAST FILENAME: days forecast, and the file in each region's folder
import sys; sys.path.insert(0,'.'); sys.path.insert(0,'s2'); from second import *; import datetime as dt
SECOND=dict(mid='median',cap=2,agree=(.6,.8)); a0,b0,fn=sys.argv[1:4]
for name,d in(('India and its neighbours','in'),('Argentina with southern Brazil','ar'),('Southern Africa','sa')):
    R=R2(f'{d}/places.json',f'{d}/{fn}'); A=dt.date.fromisoformat(str(np.load(f'{d}/{fn}')['A'])); a,b=[(dt.date.fromisoformat(x)-A).days for x in(a0,b0)]; KA=np.where(R.KA)[0]; O=np.full_like(R.O,np.nan); O[:,a:b+1]=R.O[:,a:b+1]; print(f'\n=== {name}, {len(KA)} kept-away stations'); won=[]
    for v,w in((0,'highs'),(1,'lows')):
        X=R.rec2(v,**SECOND); odd=0
        for r in range(R.F.shape[1]):
            for l in range(1,8):
                if r+l<O.shape[1]:
                    q=(np.abs(R.F[v,r,:,0,l]-O[v,r+l])>25)&(np.abs(X[r,:,l]-O[v,r+l])>25)&R.KA; odd+=int(q.sum()); O[v,r+l][q]=np.nan
        def score(S,leads,B=2000):
            n=np.zeros(300);p=n.copy();x=n.copy()
            for l in leads:
                for r in range(R.F.shape[1]):
                    if r+l<O.shape[1]: o=O[v,r+l][S]; f=R.F[v,r][S][:,0,l]; y=X[r][S][:,l]; q=np.isfinite(o)&np.isfinite(f)&np.isfinite(y); n[r+l]+=q.sum(); p[r+l]+=np.abs(f-o)[q].sum(); x[r+l]+=np.abs(y-o)[q].sum()
            k=np.arange(a,b+1); s=np.random.default_rng(0).integers(0,len(k),(B,int(np.ceil(len(k)/3)))); i=k[((s[:,:,None]+np.arange(3)).reshape(B,-1)[:,:len(k)])%len(k)]; return p.sum()/n.sum(),x.sum()/n.sum(),100*(1-x.sum()/p.sum()),*np.percentile(100*(1-x[i].sum(1)/p[i].sum(1)),[2.5,97.5]),int(n.sum())
        rep=np.isfinite(O[v][a:b+1][:,KA]); n=int((rep.mean(0)>=.8).sum()); days=int((rep.mean(1)>=.5).sum()); ok=n>=15 and days>=.8*(b-a+1); print(f'{w}: stations with 80 % of the days {n}, days {days} of {b-a+1}, odd left out {odd}')
        for l in(1,3,5,7): s=score(KA,(l,)); p=s[2]>0 and(l==7 or s[3]>0); ok&=p; print(f"  day {l}: best match {s[0]:.2f}, ours {s[1]:.2f} °C, smaller by {s[2]:.0f} % ({s[3]:.0f} to {s[4]:.0f}), {s[5]} cases {'ok' if p else 'NOT MET'}")
        s=score(KA,(1,2,3,4,5)); p=s[2]>=5; ok&=p; print(f"  days 1 to 5: {s[2]:.1f} % ({s[3]:.0f} to {s[4]:.0f}) {'ok' if p else 'NOT MET'}")
        for c in sorted({R.P[k]['country'] for k in KA}): q=np.array([k for k in KA if R.P[k]['country']==c]); s=score(q,(1,3,5,7),10); p=len(q)<5 or s[2]>=-3; ok&=p; print(f"  {c}, {len(q)} stations: {s[2]:.0f} % {'' if p else 'NOT MET'}")
        e,x=R.tally(X,v,KA,(a,b)); g=100*(x/np.where(e>0,e,np.nan)-1); bad=sorted([(round(float(t)),R.P[k]['name']) for t,k in zip(g,KA) if t>5],reverse=True); p=(g>15).sum()<=.1*(e>0).sum(); ok&=p; print(f"  better at {int((x<e).sum())} of {int((e>0).sum())}; worse by more than 15 %: {int((g>15).sum())} {'ok' if p else 'NOT MET'}; by more than 5 %: {bad}"); print(f"  {w.upper()} {'WON' if ok else 'NOT WON'}"); won+=[w] if ok else []
    print('->',' and '.join(won) or 'nothing','won')
