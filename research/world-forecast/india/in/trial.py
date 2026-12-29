# The count of RULE.md for India and its neighbours. trial.py FILE FIRST LAST (days forecast)
import sys; sys.path.insert(0,'in'); from rec import *; import datetime as dt
z=np.load(sys.argv[1]); F,O=z['F'],z['O'].copy(); A=dt.date.fromisoformat(str(z['A'])); a,b=[(dt.date.fromisoformat(x)-A).days for x in sys.argv[2:4]]
S=np.where(KA)[0]; print('kept-away stations',len(S),'learning',(~KA).sum(),'days',sys.argv[2],'to',sys.argv[3]); Y={v:recipe(F,O,v) for v in(0,1)}
O2=np.full_like(O,np.nan); O2[:,a:b+1]=O[:,a:b+1]; RU=range(F.shape[1])
odd=0
for v in(0,1):
    for r in RU:
        for l in range(1,8):
            if r+l<O2.shape[1]:
                x=(np.abs(F[v,r,:,0,l]-O2[v,r+l])>25)&(np.abs(Y[v][r,:,l]-O2[v,r+l])>25)&KA
                if x.any(): odd+=int(x.sum()); O2[v,r+l][x]=np.nan
ok=True; rep=np.isfinite(O2[0][a:b+1][:,S]); n=int((rep.mean(0)>=.8).sum()); days=int((rep.mean(1)>=.5).sum()); print('odd left out',odd,'| stations with 80 % of the days',n,'| days with half the stations',days,'of',b-a+1)
for v,nm in((0,'highs'),(1,'lows')):
    for l in(1,3,5,7):
        s=score(Y[v],F,O2,v,S,(l,),RU); p=s['ours']<s['best'] and (l==7 or s['lo']>0); ok&=p; print(f"{nm} day {l}: best match {s['best']:.2f}, ours {s['ours']:.2f} °C, smaller by {s['gain']:.0f} % ({s['lo']:.0f} to {s['hi']:.0f}), {s['n']} cases {'ok' if p else 'NOT MET'}")
    s=score(Y[v],F,O2,v,S,(1,2,3,4,5),RU); p=s['gain']>=5; ok&=p; print(f"{nm} days 1 to 5: smaller by {s['gain']:.1f} % ({s['lo']:.0f} to {s['hi']:.0f}) {'ok' if p else 'NOT MET'}")
    for c in sorted({P[k]['country'] for k in S}):
        q=np.array([k for k in S if P[k]['country']==c]); s=score(Y[v],F,O2,v,q,(1,3,5,7),RU)
        if s: p=len(q)<5 or s['gain']>=-3; ok&=p; print(f"   {c}, {len(q)} stations: {s['gain']:.0f} % {'' if p else 'NOT MET'}")
    w=[(score(Y[v],F,O2,v,np.array([k]),(1,3,5,7),RU,B=10),P[k]['name']) for k in S]; w=sorted((s['gain'],nn) for s,nn in w if s); print('   stations better:',sum(g>0 for g,_ in w),'of',len(w),'| worst:',', '.join(f'{nn} {g:.0f} %' for g,nn in w[:3]))
ok&=n>=15 and days>=.8*(b-a+1); print('wind and rain: left as best match has them, so not worse'); print('WON' if ok else 'NOT WON')
