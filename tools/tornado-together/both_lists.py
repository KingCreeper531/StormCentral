"""Both paths' marks taken together, against the join at the same number of marks: python both_lists.py <work/> <folder with one, two and line.parquet/> counted/days.txt     Added after lost.py; it only explains (WHERE-LOST.md)."""
import sys

import numpy as np
import pandas as pd

import rows,count as C,differ as D
from multiprocessing import Pool
work,folder,listed=sys.argv[1:]
days=rows.allowed(open(listed).read().split()); T=C.Truth(work); w=rows.day_weights(days,work); ww=np.array([w[d] for d in days])
q={n:pd.read_parquet(f'{folder}/{n}.parquet') for n in('one','two','line')}; by={n:dict(tuple(v.groupby('day'))) for n,v in q.items()}
h={n:D.threshold(C.Counted(T,days,q[n]),ww,2.7) for n in('one','two')}
def marks(a):
    n,d,l=a; return D.begun(by[n].get(d,q[n][:0]),l,T.near(d)[0],d)
def run(n,l):
    with Pool(4) as p: return p.map(marks,[(n,d,l) for d in days],chunksize=4)
def before(sets):
    s=0;t10=0;tot=0
    for d,*ms in zip(days,*sets):
        tor=T.near(d)[0]; first={}
        for m in ms:
            for x in m:
                for j in x[5]: first[j]=min(first.get(j,1e18),x[0])
        for j,x in enumerate(tor):
            if x['day']!=d: continue
            tot+=1; v=(x['t0']-first.get(j,1e18))/60; s+=v>0; t10+=v>=10
    return s,t10,tot
m1,m2=run('one',h['one']),run('two',h['two'])
shared=sum(any(D.together(x,y) for y in b) for a,b in zip(m1,m2) for x in a); n1,n2=sum(map(len,m1)),sum(map(len,m2)); u=n1+n2-shared
right=sum(bool(x[5]) for a in m1 for x in a)+sum(bool(x[5]) for a,b in zip(m1,m2) for x in b if not any(D.together(x,y) for y in a))
print('marks',n1,n2,'shared',shared,'union',u,'right of them',right,before([m1,m2]))
lo,hi=0.05,0.35
for _ in range(9):
    mid=(lo+hi)/2; m=run('line',mid); n=sum(map(len,m))
    if n>u: lo=mid
    else: hi=mid
m=run('line',hi); print('join at',round(hi,3),sum(map(len,m)),'marks, right',sum(bool(x[5]) for a in m for x in a),before([m]))
for n in('one','two'):
    lo,hi=0.03,0.35
    for _ in range(9):
        mid=(lo+hi)/2; m=run(n,mid)
        if sum(map(len,m))>u: lo=mid
        else: hi=mid
    m=run(n,hi); print(n,'at',round(hi,3),sum(map(len,m)),'right',sum(bool(x[5]) for a in m for x in a),before([m]))
import judge as J
def per(sets):
    out=[]
    for d,*ms in zip(days,*sets):
        out.append([before_day(d,ms,0),before_day(d,ms,10),sum(x['day']==d for x in T.near(d)[0])])
    return np.array(out,float)
def before_day(d,ms,k):
    tor=T.near(d)[0]; f={}
    for m in ms:
        for x in m:
            for j in x[5]: f[j]=min(f.get(j,1e18),x[0])
    return sum((x['t0']-f.get(j,1e18))/60>(0 if k==0 else k-1e-9) for j,x in enumerate(tor) if x['day']==d)
U=per([m1,m2]); L=per([run('line',0.254)]); w_=J.draws(days); big=np.argsort(-U[:,2])[:3]
for k,n in((0,'before touchdown'),(1,'10 minutes or more')):
    d=U[:,k]-L[:,k]; e=d.copy(); e[big]=0
    print(n,int(d.sum()),'90%',np.percentile(d@w_,[5,95]).round(),'99%',np.percentile(d@w_,[.5,99.5]).round(),'without the three biggest',int(e.sum()),np.percentile(e@w_,[5,95]).round())
