# The count of RULE.md. trial.py FILE FIRST LAST (days forecast)
import sys; sys.path.insert(0,'.'); from safe import *; import datetime as dt
SAFE=dict(coast=.3,guard=(.05,.2,.3)); f,a,b=sys.argv[1:4]; R=Region('ar/places.json',f); A=dt.date.fromisoformat(str(np.load(f)['A'])); a,b=[(dt.date.fromisoformat(x)-A).days for x in(a,b)]; KA=np.where(R.KA)[0]
Y={n:{v:R.recipe(v,**k) for v in(0,1)} for n,k in(('with the safeguard',SAFE),('without it',{}))}; O=np.full_like(R.O,np.nan); O[:,a:b+1]=R.O[:,a:b+1]; odd=0
def score(X,v,S,leads,B=2000):
    n=np.zeros(300);p=n.copy();x=n.copy()
    for l in leads:
        for r in range(R.F.shape[1]):
            if r+l<O.shape[1]: o=O[v,r+l][S]; f=R.F[v,r][S][:,0,l]; y=X[r][S][:,l]; q=np.isfinite(o)&np.isfinite(f)&np.isfinite(y); n[r+l]+=q.sum(); p[r+l]+=np.abs(f-o)[q].sum(); x[r+l]+=np.abs(y-o)[q].sum()
    k=np.arange(a,b+1); nb=int(np.ceil(len(k)/3)); s=np.random.default_rng(0).integers(0,len(k),(B,nb)); i=k[((s[:,:,None]+np.arange(3)).reshape(B,-1)[:,:len(k)])%len(k)]; g=100*(1-x[i].sum(1)/p[i].sum(1)); return p.sum()/n.sum(),x.sum()/n.sum(),100*(1-x.sum()/p.sum()),*np.percentile(g,[2.5,97.5]),int(n.sum())
for v in(0,1):
    for r in range(R.F.shape[1]):
        for l in range(1,8):
            if r+l<O.shape[1]:
                q=(np.abs(R.F[v,r,:,0,l]-O[v,r+l])>25)&(np.abs(Y['with the safeguard'][v][r,:,l]-O[v,r+l])>25)&R.KA
                if q.any(): odd+=int(q.sum()); O[v,r+l][q]=np.nan
rep=np.isfinite(O[0][a:b+1][:,KA]); n=int((rep.mean(0)>=.8).sum()); d=int((rep.mean(1)>=.5).sum()); print('kept away',len(KA),'| with 80 % of the days',n,'| days',d,'of',b-a+1,'| odd left out',odd)
for nm in Y:
    print('==',nm); ok=n>=15 and d>=.8*(b-a+1); bad=[]
    for v,w in((0,'highs'),(1,'lows')):
        for l in(1,3,5,7): s=score(Y[nm][v],v,KA,(l,)); p=s[2]>0 and(l==7 or s[3]>0); ok&=p; print(f"{w} day {l}: best match {s[0]:.2f}, ours {s[1]:.2f} °C, smaller by {s[2]:.0f} % ({s[3]:.0f} to {s[4]:.0f}), {s[5]} cases {'ok' if p else 'NOT MET'}")
        s=score(Y[nm][v],v,KA,(1,2,3,4,5)); p=s[2]>=5; ok&=p; print(f"{w} days 1 to 5: smaller by {s[2]:.1f} % ({s[3]:.0f} to {s[4]:.0f}) {'ok' if p else 'NOT MET'}")
        for c in sorted({R.P[k]['country'] for k in KA}): q=np.array([k for k in KA if R.P[k]['country']==c]); s=score(Y[nm][v],v,q,(1,3,5,7),10); p=len(q)<5 or s[2]>=-3; ok&=p; print(f"   {c}, {len(q)} stations: {s[2]:.0f} % {'' if p else 'NOT MET'}")
        e,x=R.tally(Y[nm][v],v,KA,(a,b)); g=100*(x/np.where(e>0,e,np.nan)-1); bad+=[(round(float(t)),R.P[k]['name'],w) for t,k in zip(g,KA) if t>5]; print('   better at',int((x<e).sum()),'of',int((e>0).sum()))
    print('worse by more than 5 %:',len(bad),sorted(bad,reverse=True)); print('WON' if ok else 'NOT WON')
