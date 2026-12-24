import pandas as pd,numpy as np,glob,json,hashlib,sys
S=__import__('os').environ['EF_DIR']+'/'
d=pd.concat([pd.read_csv(f,low_memory=False) for f in sorted(glob.glob(S+'data/Storm*.gz'))])
t=d[(d.EVENT_TYPE=='Tornado')].dropna(subset=['BEGIN_LAT','END_LAT','TOR_F_SCALE']).copy()
off=t.CZ_TIMEZONE.str.extract(r'(-?\d+)$')[0].astype(float)
for a in('BEGIN','END'):
    t[a]=pd.to_datetime(t[a+'_DATE_TIME'],format='%d-%b-%y %H:%M:%S')-pd.to_timedelta(off,unit='h')
t=t[(t.END>=t.BEGIN)].sort_values('BEGIN').reset_index(drop=True)
def km(a,b,c,e):
    p=np.pi/180;x=(e-b)*p*np.cos((a+c)/2*p);y=(c-a)*p;return 6371*np.hypot(x,y)
# join county pieces: end of one = start of next (within 1.5 km and 3 min), different county
par=list(range(len(t)))
def f(i):
    while par[i]!=i:i=par[i]
    return i
B=t.BEGIN.values;E_=t.END.values;m=np.timedelta64(1,'m')
bl,bo,el,eo=[t[c].values for c in('BEGIN_LAT','BEGIN_LON','END_LAT','END_LON')]
cz=(t.STATE+t.CZ_NAME).values
used=set()
order=np.argsort(E_)
for i in range(len(t)):
    lo=np.searchsorted(B,E_[i]-3*m);hi=np.searchsorted(B,E_[i]+3*m,'right')
    best=None
    for j in range(lo,hi):
        if j==i or cz[j]==cz[i] or j in used or B[j]<B[i]:continue
        k=km(el[i],eo[i],bl[j],bo[j])
        if k<1.5 and (best is None or k<best[0]):best=(k,j)
    if best and f(best[1])!=f(i):
        used.add(best[1]);par[f(best[1])]=f(i)
t['g']=[f(i) for i in range(len(t))]
cl={'EFU':-1,'EF0':0,'EF1':1,'EF2':2,'EF3':3,'EF4':4,'EF5':5}
t['ef']=t.TOR_F_SCALE.map(cl)
R=json.load(open(S+'work/sites.json'))
rk=list(R);rl=np.array([R[k][:2] for k in rk])
out=[]
for g,x in t.groupby('g'):
    x=x.sort_values('BEGIN')
    path=[]
    for r in x.itertuples():
        path+= [[r.BEGIN.timestamp(),r.BEGIN_LAT,r.BEGIN_LON],[r.END.timestamp(),r.END_LAT,r.END_LON]]
    mid=path[len(path)//2] if len(path)>2 else [0,(path[0][1]+path[1][1])/2,(path[0][2]+path[1][2])/2]
    k=km(mid[1],mid[2],rl[:,0],rl[:,1]);o=np.argsort(k)[:3]
    day=(x.BEGIN.min()-pd.Timedelta(hours=12)).strftime('%Y-%m-%d')
    h=int(hashlib.sha256(('ef|'+day).encode()).hexdigest()[:8],16)/2**32
    out.append(dict(id=int(x.EVENT_ID.iloc[0]),ef=int(x.ef.max()),day=day,fit=h<.6,path=path,n=len(x),len_mi=float(x.TOR_LENGTH.sum()),wid_yd=float(x.TOR_WIDTH.max()),
      radars=[[rk[i],round(float(k[i]),1)] for i in o],state=x.STATE.iloc[0],mins=(path[-1][0]-path[0][0])/60))
D=pd.DataFrame(out);print(len(t),'pieces',len(D),'tornadoes')
near=D[D.radars.map(lambda r:r[0][1])<=160];print('within 160 km',len(near),len(near)/len(D))
print(near.ef.value_counts().sort_index());print(near.groupby('ef').fit.mean());print(near.mins.describe())
rng=np.random.default_rng(1)
want={-1:150,0:750,1:750,2:650}
parts=[]
for e,xx in near.groupby('ef'):
    n=want.get(e,10**9);n=min(n,len(xx))
    y=xx.iloc[rng.permutation(len(xx))[:n]].copy();y['w']=len(xx)/n;parts.append(y)
P=pd.concat(parts);P=P.iloc[rng.permutation(len(P))]
print(len(P),P.groupby(['fit','ef']).size().unstack())
P.to_json(S+'work/events.json',orient='records')
