import sys,json,subprocess,tempfile,os,warnings; warnings.filterwarnings('ignore')
S=sys.argv[1]; F=S+'/cr/data'; sys.path.insert(0,S+'/cold/research/cold-rain-lead'); sys.argv=['x',F]
import count,numpy as np,pandas as pd
from multiprocessing import Pool
cold=[(m['t'],'cold') for m in json.load(open(F+'/moments.json')) if m['part']!='squall']; w=json.load(open(F+'/warm.json')); warm=[(m['t'],'warm') for m in w]
r=np.random.default_rng(9); days=sorted({m['t'][:10] for m in w}); more=[(f"{pd.Timestamp(d)+pd.Timedelta(minutes=int(m)):%Y-%m-%dT%H:%M}",'more') for d in days for m in r.integers(1080,1440,4)]
def f(x):
    t,k=x; t=pd.Timestamp(t); 
    try: d=count.attr(t)
    except FileNotFoundError: return None
    c=(count.air(t,count.P)<50).tolist() if k!='more' else [False]*len(count.P); o={}
    with tempfile.TemporaryDirectory() as q:
        json.dump(dict(now=int(t.timestamp()*1000),rows=d.assign(valid=d.valid.dt.strftime("%Y-%m-%dT%H:%M:%SZ")).to_dict("records"),places=count.P.tolist(),cold=c),open(q+'/i','w'),default=str)
        for v in('old','two'): subprocess.run(['node',f'{S}/cmp/{v}.mjs',q+'/i',q+'/'+v],check=True); o[v]=json.load(open(q+'/'+v))
    return str(t),k,c,o['old'],o['two']
if __name__=='__main__':
    with Pool(4) as p: R=[x for x in p.map(f,warm+more+cold,chunksize=6) if x]
    json.dump([x[:2]+(x[3],x[4]) for x in R],open(S+'/cmp/out.json','w'))
    for k in('cold','warm','more'):
        n=ch=lost=lead=told=0; ex=[]
        for t,kk,c,a,b in R:
            if kk!=k: continue
            for x,y in zip(a,b):
                assert x[0]==y[0]; n+=1; lost+=bool(set(x[2])-set(y[2])); 
                if x[2]!=y[2]: ch+=1
                if x[3]!=y[3]: lead+=1; ex.append(('LEAD',t,x[0],x[3],y[3]))
                if x[4]!=y[4]: told+=1; ex.append(('TOLD',t,x[0],x[4],y[4]))
        print(k,'moments',sum(x[1]==k for x in R),'| looks with more than five on the way',n,'| list longer',ch,'| one missing that was there',lost,'| other lead',lead,'| other notification',told); print(*ex[:12],sep='\n')
