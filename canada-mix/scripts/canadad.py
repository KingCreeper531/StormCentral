"""canada-mix/RULES.md, test D: deep winter. Counted once."""
import json,datetime as dt,numpy as np,inspect
import canada as c
src=inspect.getsource(c.testB).replace("cb2/data","cd2/data").replace("[dt.date(2026,3,2)+dt.timedelta(5*i) for i in range(37)]","[dt.date(2025,12,3)+dt.timedelta(4*i) for i in range(22)]"); assert 'cd2/data/{s}' in src and '2025,12,3' in src
exec(src,c.__dict__)
T=json.load(open('data/models/truth_d25.json'))
for i,d in json.load(open('data/models/truth_d26.json')).items(): T.setdefault(i,{}).update(d)
c.T2=T; ids,lo,D,P=c.testB(); O=c.truth(ids,D); M=c.mix(P['blend'],P['best']); B=P['best']; L=c.LEADS; good=True
def rule(n,ok):
    global good; good&=bool(ok); print(f"   rule {n}: {'holds' if ok else 'FAILS'}")
loss=lambda g:g[4]<0 and g[2]<=-.1
h,l,r=(c.gain(O,M,B,v) for v in(0,1,2)); print(f'TEST D: {len(D)} days, {len(ids)} places\n highs',c.say(h)); rule(1,h[3]>0 and h[2]>=.1); print(' lows',c.say(l)); rule(2,l[3]>-.1); print(' rain, % of days wrong (shown)',c.say(r)); bad=[]
for k,n in enumerate(L):
    for v,w in((0,'high'),(1,'low')):
        g=c.gain(O[:,:,k],M[:,:,k],B[:,:,k],v); print(f'   day {n} {w}: {c.say(g)}'); bad+=[(n,w)] if loss(g) else []
rule(3,not bad)
for n,m in(('East',lo>-90),('West',lo<=-90)):
    m=np.broadcast_to(m[None,:,None],O.shape[:3]); a,b=c.gain(O,M,B,0,m),c.gain(O,M,B,1,m); print(f' {n}: highs {c.say(a)}\n   lows {c.say(b)}'); rule(5,a[2]>0 and not loss(b))
lean=lambda X,v,m:float(np.nanmean(np.where(m,X[...,v]-O[...,v],np.nan)))
for v,lim,n in((1,-4,'low under -4 F'),(1,-22,'low under -22 F'),(0,14,'high under 14 F')):
    m=(M[...,v]+B[...,v])/2<lim; g=c.gain(O,M,B,v,m); print(f' {n}: {c.say(g)}; leans {lean(B,v,m):+.2f} -> {lean(M,v,m):+.2f}'); rule('bitter',not loss(g))
    for lead in(1,3,5):
        k=L.index(lead); q=m.copy(); q[:,:,[x for x in range(5) if x!=k]]=False; print(f'     day {lead}: {c.say(c.gain(O,M,B,v,q))}; leans {lean(B,v,q):+.2f} -> {lean(M,v,q):+.2f}') if q.sum()>50 else None
print('PASSES' if good else 'DOES NOT PASS')
