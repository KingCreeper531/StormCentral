from judge import *
import statistics as st
def cleaned(s):
  # out: any reading more than 1.5 ft from the median of the 7 around it that is not part of a lasting change; whole-datum offsets stay out by the 12 ft cap
  o=[]
  for i,(t,v) in enumerate(s):
    m=st.median(x for _,x in s[max(0,i-3):i+4])
    if abs(v-m)<=1.5:o.append((t,v))
  return o
def big(s,cap=12):
  out=[]
  t=[a for a,_ in s]
  for i,(ti,v) in enumerate(s):
    j=bisect.bisect_left(t,ti-H*3);b=[x for y,x in s[j:i] if ti-H*3<=y<ti-H*.95]
    if len(b)<2:continue
    k=bisect.bisect_left(t,ti+H*.75);later=[x for y,x in s[k:k+4] if y<=ti+H*2]
    base=max(b[-3:]);r=v-base
    if later and st.median(later)-base>=r/2 and r<=cap:out.append((ti,round(r,2)))
  return out
X={k:cleaned(load(k) or []) for k,q in Q.items() if q[3] in('IJ','ER','RS','SM')}
J=[k for k in X if ' IJ ' in k and len(X[k])>=24];C=[k for k in X if ' IJ ' not in k and len(X[k])>=24];B={k:big(X[k]) for k in J+C}
print(len(J),len(C))
for thr in(.5,1,1.5,2,3):
  j=[k for k in J if any(r>=thr for _,r in B[k])];it=[k for k in j if [t for t,r in B[k] if r>=thr][0]<=sent[k]];c=[k for k in C if any(r>=thr for _,r in B[k])]
  print(thr,'ft/h jams',len(j),f'{len(j)/len(J):.0%}','in time',len(it),f'{len(it)/len(J):.0%}','floods',len(c),f'{len(c)/len(C):.0%}')
for thr in(1,2,3):
  W={}
  jt=collections.defaultdict(list)
  for x in A:
    if x['hvtec_cause']=='IJ':jt[x['hvtec_nwsli']].append((D.datetime.fromisoformat(x['utc_issue']),D.datetime.fromisoformat(x['utc_expire'])))
  fl=collections.defaultdict(list)
  for x in A:
    if x['hvtec_cause'] in('ER','RS','SM'):fl[x['hvtec_nwsli']].append((D.datetime.fromisoformat(x['utc_issue']),D.datetime.fromisoformat(x['utc_expire'])))
  for k,q in Q.items():
    if ' winter ' not in k:continue
    s=cleaned(load(k) or [])
    if len(s)<500:continue
    w=W.setdefault(q[3],collections.Counter());w['winters']+=1;last=None
    for t,r in big(s):
      if r<thr or(last and t-last<H*48):continue
      last=t;w['speaks']+=1;w['jam' if any(a-H*72<=t<=b for a,b in jt[q[0]]) else 'flood' if any(a-H*72<=t<=b for a,b in fl[q[0]]) else 'nothing']+=1
  print('winters at',thr,'ft/h',{k:dict(v) for k,v in W.items()})
by=collections.defaultdict(list);[by[k.split()[0]].append(max([r for _,r in B[k]] or [0])) for k in C]
jb=[k for k in J if len(by[k.split()[0]])>=3];print('rise larger than any rain flood of the same gauge:',sum(max([r for _,r in B[k]] or [0])>max(by[k.split()[0]]) for k in jb),'of',len(jb))
s=load('MONV1 famous')
print('Montpelier',[(str(t)[8:16],v) for t,v in s if D.datetime(2018,1,12,20)<=t<=D.datetime(2018,1,13,14)][::3])
for k in('GAYC3 famous','SWFC2 famous'):
  s=cleaned(load(k));print(k,max(big(s,40),key=lambda z:z[1]),[(str(t)[8:13],v) for t,v in s][::48])
print([ (k,max(r for _,r in B[k]),str(sent[k])) for k in J if B[k]][:95:6])
print('no levels:',[k for k,q in Q.items() if q[3]=='IJ' and k not in J])
