import json,csv,datetime as D,bisect,collections,os,sys
Q=json.load(open('q.json')) if os.path.exists('q.json') else {};A=json.load(open('fl.json'));H=D.timedelta(hours=1)
def load(k):
  p='d/'+k.replace(' ','_')+'.csv';out=[]
  if not os.path.exists(p):return None
  with open(p) as f:
    r=csv.reader(f);h=next(r,None)
    if not h or h[0]!='station':return []
    cs=[i for i,c in enumerate(h) if c.startswith('HGI')] or [i for i,c in enumerate(h) if c.startswith('HPI') or c.startswith('HG')]
    cs.sort(key=lambda i:h[i])
    if not cs:return []
    rows=list(r);best=max(cs,key=lambda i:sum(len(x)>i and x[i] not in('','M') for x in rows))
    for x in rows:
      if len(x)>best and x[best] not in('','M'):
        try:v=float(x[best])
        except ValueError:continue
        if -20<v<2000:out.append((D.datetime.fromisoformat(x[1]),v))
  return sorted(set(out))
def rises(s):
  """per reading: rise over the lowest-time reading within the last 60 minutes (gaps longer than 70 min between readings are skipped)"""
  out=[];j=0;t=[a for a,_ in s]
  for i,(ti,v) in enumerate(s):
    j=bisect.bisect_left(t,ti-H)
    if j>=i and i and ti-t[i-1]<=D.timedelta(minutes=70):j=i-1
    if j<i:
      lo=min(x for _,x in s[j:i]);out.append((ti,round(v-lo,2),lo,i))
  return out
def held(s,t,i,rise,lo):
  k=bisect.bisect_left([a for a,_ in s],t+H*.75);later=[v for a,v in s[k:k+8] if a<=t+H*2]
  return bool(later) and later[0]-lo>=rise/2
def speaks(s,thr):
  out=[]
  for t,r,lo,i in rises(s):
    if r>=thr and held(s,t,i,r,lo) and (not out or t-out[-1][0]>D.timedelta(hours=48)):out.append((t,r))
  return out
sent={f"{x['hvtec_nwsli']} {x['hvtec_cause']} {x['vtec_year']}-{x['eventid']}":D.datetime.fromisoformat(x['utc_prodissue'] or x['utc_issue']) for x in A}
if __name__=='__main__':
  J=[k for k,q in Q.items() if q[3]=='IJ'];C=[k for k,q in Q.items() if q[3] in('ER','RS','SM')];X={k:load(k) for k in J+C}
  ok=lambda k:X[k] and len(X[k])>=24
  mx=lambda k:max([r for t,r,lo,i in rises(X[k]) if held(X[k],t,i,r,lo)] or [0])
  print('jams',len(J),'with levels',sum(bool(ok(k)) for k in J),'| floods',len(C),'with levels',sum(bool(ok(k)) for k in C))
  J=[k for k in J if ok(k)];C=[k for k in C if ok(k)]
  import statistics as st;gap=lambda k:st.median((b[0]-a[0]).total_seconds()/60 for a,b in zip(X[k],X[k][1:]))
  print('minutes between readings, jams:',collections.Counter(int(gap(k)) for k in J).most_common(5))
  for thr in(2.0,1.0,1.5,3.0):
    j=[k for k in J if speaks(X[k],thr)];it=[k for k in j if speaks(X[k],thr)[0][0]<=sent[k]];c=[k for k in C if speaks(X[k],thr)]
    print('RULE A' if thr==2 else '  (afterwards)',thr,'ft: jams',len(j),'of',len(J),'in time',len(it),'| floods',len(c),'of',len(C))
  by=collections.defaultdict(dict)
  for k in C:by[k.split()[0]][k]=mx(k)
  jb=[k for k in J if len(by[k.split()[0]])>=3];hit=[];it=[]
  for k in jb:
    s=speaks(X[k],max(1.25*max(by[k.split()[0]].values()),.3))
    if s:hit.append(k);it+= [k] if s[0][0]<=sent[k] else []
  fc=fn=0
  for g,m in by.items():
    if len(m)<4:continue
    for k in m:
      fn+=1;fc+=m[k]>max(1.25*max(v for q,v in m.items() if q!=k),.3)
  print('RULE B jams',len(hit),'of',len(jb),'in time',len(it),'| floods',fc,'of',fn)
  m=sorted(mx(k) for k in J);n=sorted(mx(k) for k in C);q=lambda a,p:a[int(p*(len(a)-1))]
  print('largest rise in an hour, quartiles: jams',[q(m,p) for p in(.1,.25,.5,.75,.9)],'floods',[q(n,p) for p in(.1,.25,.5,.75,.9,.95,.99)])
  # point 3
  jt=collections.defaultdict(list)
  for k,x in((k,x) for k,x in((f"{x['hvtec_nwsli']} IJ {x['vtec_year']}-{x['eventid']}",x) for x in A) if x['hvtec_cause']=='IJ'):jt[x['hvtec_nwsli']].append((D.datetime.fromisoformat(x['utc_issue']),D.datetime.fromisoformat(x['utc_expire'])))
  for thr in(2.0,3.0):
    W={'jam':[0,0,0,0],'other':[0,0,0,0]};ex=[]
    for k,q in Q.items():
      if ' winter ' not in k:continue
      s=load(k)
      if not s or len(s)<500:continue
      w=W[q[3]];w[0]+=1
      for t,r in speaks(s,thr):
        w[1]+=1;near=any(a-D.timedelta(hours=72)<=t<=b for a,b in jt[q[0]]);w[2]+=near
        if not near:ex.append((q[0],str(t),r))
    print('POINT 3 at',thr,W);print(ex[::max(1,len(ex)//25)])
  for k in[k for k in Q if 'famous' in k]:
    s=load(k);print(k,len(s or []),s and [(str(t)[5:16],r) for t,r in speaks(s,1.0)][:5],s and ('max rise',max([r for _,r,_,_ in rises(s)] or [0]),'level',min(v for _,v in s),max(v for _,v in s)))
