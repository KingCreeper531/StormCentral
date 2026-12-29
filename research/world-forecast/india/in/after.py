# Looked at after the count; changes nothing in it.
import sys; sys.path.insert(0,'in'); from rec import *
z=np.load('in/december.npz'); F,O=z['F'],z['O']; a,b=65,84; O2=np.full_like(O,np.nan); O2[:,a:b+1]=O[:,a:b+1]; S=np.where(KA)[0]; RU=range(F.shape[1])
def big(F): return recipe(F,O,v)
for v,n in((0,'highs'),(1,'lows')):
    print(n); 
    raw=np.nanmean(F[v],2); one=recipe(F,O,v,members=(0,)); al=recipe(F,O,v)
    for nm,X in(('plain mean of the four, no correction',raw),('ECMWF 9 km alone, corrected',one),('all of it',al)):
        s=score(X,F,O2,v,S,(1,2,3,4,5),RU); print(f"  {nm}: {s['gain']:.0f} % ({s['lo']:.0f} to {s['hi']:.0f})")
    e=lambda X:np.nanmean([X[r][S][:,l]-O2[v,r+l][S] for r in RU for l in(1,2,3,4,5) if r+l<=b],0)
    bb,oo=e(F[v][:,:,0]),e(al); print('  mean error best',round(float(np.nanmean(bb)),2),'ours',round(float(np.nanmean(oo)),2)); 
    for k in np.argsort(-np.abs(oo))[:5]: print('   ',P[S[k]]['name'],P[S[k]]['el'],'m best',round(float(bb[k]),2),'ours',round(float(oo[k]),2),'km to the next learning station',int(np.sort(KM[S[k]][~KA])[0]))
    big_=lambda X:[np.nanmean(np.abs(np.array([X[r][S][:,l]-O2[v,r+l][S] for r in RU for l in(1,2,3) if r+l<=b]))>t)*1 for t in(2,3)]
    q=lambda X:np.concatenate([(X[r][S][:,l]-O2[v,r+l][S]) for r in RU for l in(1,2,3) if r+l<=b]); 
    for nm,X in(('best',F[v][:,:,0]),('ours',al)): y=q(X); y=np.abs(y[np.isfinite(y)]); print('   days 1-3',nm,'within 1 °C',round(100*(y<=1).mean()),'% , off by more than 3 °C',round(100*(y>3).mean(),1),'%')
