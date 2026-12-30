import pandas as pd,numpy as np,json,datetime as dt
m=pd.read_parquet('pack/rows.parquet'); fold=lambda d:dt.date.fromisoformat(d).toordinal()//14%5
kept=lambda p,s,f:min((h for h in ('same','own') if p>1 or h=='same'),key=lambda h:min(json.load(open(f'out/{h}/{p}-{s}-{f}.json'))['loss']))
for p in (8,4,2,1):
    for s in (1,2,3): m[f'T{p}{s}']=m[['day','row']].merge(pd.concat([pd.read_parquet(f'out/{kept(p,s,f)}/{p}-{s}-{f}.parquet') for f in range(5)]),on=['day','row'],how='left')['T'].to_numpy()
n=pd.concat([pd.read_parquet(x)[['day','row','A','W']] for x in ('../ro/nets-1.parquet','../rdata/nets-2.parquet')]).drop_duplicates(['day','row'])
m=m.merge(n,on=['day','row'],how='left'); print('old A there',m.A.notna().mean(),'W',m.W.notna().mean())
m['f']=m.day.map(fold); m['b']=np.log(m.without/(1-m.without))
j=m[m.judge].copy()
j['key']=np.where(j.y==1,j.who,j.day+'/'+j.storm.astype(str)+'/'+(j.t//1800).astype(int).astype(str)); j['w']=1/j.groupby('key').key.transform('size')
def share(q,cs):
    num=np.zeros(len(cs)); den=0
    for f,g in q.groupby('f'):
        Y,N=g[g.y==1],g[g.y==0]; nb,nw,nv=N.b.to_numpy(),N.w.to_numpy(),N[cs].to_numpy()
        for b,w,v in zip(Y.b,Y.w,Y[cs].to_numpy()):
            k=abs(nb-b)<=.2
            if k.any(): num+=w*((v>nv[k])+.5*(v==nv[k])).T@nw[k]/nw[k].sum(); den+=w
    return dict(zip(cs,(100*num/den).round(1).tolist()))
T=[c for c in m if c.startswith('T') and c[1:].isdigit()]
j['Tm']=j[['T11','T12','T13']].mean(axis=1)
print('all judged',share(j,['b',*T,'Tm']))
k=j[j.A.notna()&j.W.notna()]; print('rows with A and W',len(k),(k.y==1).sum(),share(k,['b','A','W','T11','T12','T13','Tm']))
k=j[j.A.notna()]; print('rows with A',len(k),share(k,['b','A','Tm'])); print('T with old A, rank corr',k[['Tm','A']].corr('spearman').iloc[0,1])
# strangers to the examples of the same fold's stop: judged rows not among the drawn examples' storms
st=set(zip(m[m.learn].day,m[m.learn].storm)); z=j[np.array([t not in st for t in zip(j.day,j.storm)])|(j.y==1).to_numpy()]; print('no rows only of storms that gave no example',len(z),share(z,['b','Tm']))
j['lead']=pd.cut(j.ahead,[0,10,20,31]); 
for l in j.lead.cat.categories: q=j[(j.y==0)|(j.lead==l)]; print('ahead',l,(q.y==1).sum(),share(q,['b','Tm']))
