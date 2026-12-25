import csv,sys,random
from datetime import datetime as D,timedelta as T
from collections import defaultdict
free=set(open('free-days.txt').read().split())
SH=int(sys.argv[1]) if len(sys.argv)>1 else 0
ob={}
for s,t,v in csv.reader(open('ob.csv')):
    try: ob[s,t[:13]]=float(v)
    except: pass
fc={}
for s,r,f,q,p,tmp,th,sn in csv.reader(open('fc.csv')):
    fc[s,r,f]=(float(q)/100,float(p or 0),float(tmp or 0),float(th or 0),float(sn or 0))
k=lambda d:d.strftime('%Y-%m-%d %H')
STEPS=[0.1,0.2,0.3,0.5,0.75,1,1.5,2,3,4,6,8,12,20]
lim=lambda q:next((x for x in STEPS if x>=max(q,0.06+1.4*q)-1e-6),20)
rows=[]
seen=set()
for (s,r,f) in fc:
    R=D.strptime(r,'%Y-%m-%d %H'); E=D.strptime(f,'%Y-%m-%d %H')
    if (E-R)!=T(hours=11): continue
    if (R+T(hours=5)-T(hours=12)).strftime('%Y-%m-%d') not in free: continue
    if (s,r) in seen: continue
    seen.add((s,r)); a=R+T(hours=5)
    for n in(6,12):
        P=[fc.get((s,r,k(R+T(hours=5+6*j)))) for j in range(1,n//6+1)]
        if None in P: continue
        o=[ob.get((s,k(a+T(hours=h+SH)))) for h in range(n)]; b=ob.get((s,k(a+T(hours=SH-1))))
        if None in o or b is None: continue
        if any(x[4]>0 or x[2]<35 for x in P): continue
        q=sum(x[0] for x in P)
        if q<0.01: continue
        rows.append((n,s,a,q,sum(o),b>=0.01 or o[0]>=0.01,max(x[2] for x in P),max(x[3] for x in P),(a+T(hours=0)).strftime('%Y-%m-%d'),max(o)))
def ci(g,f):
    d=defaultdict(list)
    for x in g:d[x[8]].append(f(x))
    K=list(d); random.seed(1); v=[]
    for _ in range(400):
        z=[y for q in random.choices(K,k=len(K)) for y in d[q]]; v.append(100*sum(z)/len(z))
    v.sort(); return f'{100*sum(f(x) for x in g)/len(g):.0f} ({v[10]:.0f}-{v[389]:.0f}) n={len(g)} days={len(K)}'
stay=lambda x:x[4]<=lim(x[3])+1e-6
print('shift',SH,'rows',len(rows))
for n in(6,12):
  for name,c in(('all',lambda x:1),('raining at start',lambda x:x[5]),('raining, warm>=68F',lambda x:x[5] and x[6]>=68),('raining, cool',lambda x:x[5] and x[6]<68)):
    g=[x for x in rows if x[0]==n and c(x)]
    if len(g)<30: continue
    print(n,'h',name,'| stays under:',ci(g,stay))
    for lo,hi in((.01,.1),(.1,.25),(.25,.5),(.5,1),(1,9)):
        h=[x for x in g if lo<=x[3]<hi]
        if len(h)>=30: print('     fcst',lo,hi,ci(h,stay),'| 2x limit or more: %.1f'%(100*sum(x[4]>=2*lim(x[3]) for x in h)/len(h)),'| 1in+ more than fcst %.1f'%(100*sum(x[4]>=x[3]+1 for x in h)/len(h)))



