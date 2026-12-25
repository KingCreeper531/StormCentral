import csv,random
from datetime import datetime as D,timedelta as T
from collections import defaultdict
free=set(open('free-days.txt').read().split())
ob={}
for s,t,v in csv.reader(open('ob.csv')):
    try: ob[s,t[:13]]=float(v)
    except: pass
fc={}
for s,r,f,q,p,tmp,th,sn in csv.reader(open('fc.csv')): fc[s,r,f]=(float(q)/100,float(p or 0),float(tmp or 0),float(sn or 0))
k=lambda d:d.strftime('%Y-%m-%d %H')
ST=[0.1,0.2,0.3,0.5,0.75,1,1.5,2,3,4,6,8,12,20]
lim=lambda q:next((x for x in ST if x>=max(q,0.06+1.4*q)-1e-6),20)
rows=[];seen=set()
for (s,r,f) in fc:
    if (s,r) in seen or r[11:]!='01': continue
    seen.add((s,r)); R=D.strptime(r,'%Y-%m-%d %H'); a=R+T(hours=5)
    if (a-T(hours=12)).strftime('%Y-%m-%d') not in free or (a+T(hours=12)).strftime('%Y-%m-%d') not in free: continue
    P=[fc.get((s,r,k(R+T(hours=5+6*j)))) for j in(1,2,3,4)]
    if None in P or any(x[3]>0 or x[2]<35 for x in P): continue
    o=[ob.get((s,k(a+T(hours=h)))) for h in range(24)]
    if None in o: continue
    q=sum(x[0] for x in P)
    if q<0.01: continue
    rows.append((q,sum(o),max(x[2] for x in P),max(x[1] for x in P),a.strftime('%Y-%m-%d'),max(o)))
def ci(g,f):
    d=defaultdict(list)
    for x in g:d[x[4]].append(f(x))
    K=list(d);random.seed(1);v=[]
    for _ in range(400):
        z=[y for c in random.choices(K,k=len(K)) for y in d[c]];v.append(100*sum(z)/len(z))
    v.sort();return f'{100*sum(f(x) for x in g)/len(g):.0f} ({v[10]:.0f}-{v[389]:.0f}) n={len(g)}'
W=lambda x:x[1]>=0.01
for nm,c in(('all',lambda x:1),('warm',lambda x:x[2]>=68),('cool',lambda x:x[2]<68)):
  for w,ww in(('chance>=20',lambda x:x[3]>=20),('it rained',W)):
    g=[x for x in rows if c(x) and ww(x)]
    print('24h',nm,w,'stays under',ci(g,lambda x:x[1]<=lim(x[0])+1e-6),'2x+ %.0f'%(100*sum(x[1]>=2*lim(x[0]) for x in g)/len(g)))
    for lo,hi in((.01,.1),(.1,.25),(.25,.5),(.5,1),(1,9)):
        h=[x for x in g if lo<=x[0]<hi]
        if len(h)>40 and nm=='warm': print('    ',lo,hi,ci(h,lambda x:x[1]<=lim(x[0])+1e-6),'2x+ %.0f'%(100*sum(x[1]>=2*lim(x[0]) for x in h)/len(h)))
