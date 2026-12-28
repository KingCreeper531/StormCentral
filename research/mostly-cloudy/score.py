import json,re,numpy as np
M={m:json.load(open(f'cl_{m}.json')) for m in('ncep_hrrr_conus','ncep_nbm_conus')}; R=json.load(open('cl_reports.json')); Hs=sorted({int(k.split()[1]) for k in M['ncep_hrrr_conus']}); hs=set(Hs)
A=['none','FEW','SCT','BKN','OVC']; OURS=['Clear','Mostly clear','Partly cloudy','Mostly cloudy','Overcast']
def sky(t):
    b=t.split(' RMK')[0]
    if re.search(r'\bVV\d',b): return None
    l=[(A.index(a),int(h)*100) for a,h in re.findall(r'\b(FEW|SCT|BKN|OVC)(\d{3})',b)]
    if l: return max(l)[0],l
    return (0,[]) if re.search(r'\b(CLR|SKC|NSC|NCD|CAVOK)\b',b) else None
ob={}; high=set()
for k,(t,x) in R.items():
    s,h=k.split()
    if int(h) not in hs: continue
    y=sky(x)
    if not y: continue
    ob[k]=y
    if any(q>12000 for _,q in y[1]): high.add(s)
allp={k.split()[0] for k in ob}; print('reports with a sky',len(ob),'airports',len(allp),'left out (never a layer over 12,000 ft):',sorted(allp-high))
new=lambda c:sum(c>x for x in(12.5,37.5,62.5,87.5)); old=lambda c:[0,1,2,4][sum(c>=x for x in(20,50,80))]
rng=np.random.default_rng(20261228)
def rows(m,keep=lambda y:True): return np.array([(int(k.split()[1])//24,M[m][k],y[0]) for k,y in ob.items() if k.split()[0] in high and M[m].get(k) is not None and keep(y)],float)
def boot(d,f):
    days=np.unique(d[:,0]); g=[d[d[:,0]==x] for x in days]; v=[]
    for _ in range(2000):
        q=f(np.concatenate([g[i] for i in rng.integers(0,len(g),len(g))])); v.append(q)
    return np.nanpercentile(np.array(v,float),[2.5,97.5],axis=0)
def show(m,d,full=True):
    w=np.array([new(c) for c in d[:,1]]); o=np.array([old(c) for c in d[:,1]]); d=np.column_stack([d,w,o]); a=2
    f=lambda d:[100*np.mean(d[d[:,3]==3,a]>=3),100*np.mean(d[d[:,3]==3,a]<=1),100*np.mean(d[d[:,3]==3,a]<=2),100*np.mean(abs(d[:,3]-d[:,a])>=2),100*np.mean(abs(d[:,4]-d[:,a])>=2),100*np.mean(abs(d[:,3]-d[:,a])>=2)-100*np.mean(abs(d[:,4]-d[:,a])>=2),100*np.mean(d[d[:,4]==2,a]>=3)]
    v,ci=f(d),boot(d,f); print(f'\n## {m}: {len(d)} hours, "Mostly cloudy" {int((w==3).sum())}')
    for n,x,l,h in zip(['Mostly cloudy: BKN or OVC','Mostly cloudy: none or FEW','Mostly cloudy: none, FEW, SCT','two steps off or more, new words','two steps off or more, today','  difference','today\'s "Partly cloudy": BKN or OVC'],v,*ci): print(f'{n:40}{x:6.1f}  ({l:.1f} to {h:.1f})')
    if full:
        print(' '*16+''.join(f'{x:>7}' for x in A)); 
        for i in range(5): r=[int(((w==i)&(d[:,a]==j)).sum()) for j in range(5)]; print(f'{OURS[i]:16}'+''.join(f'{x:7}' for x in r)+'   '+' '.join(f'{100*x/max(1,sum(r)):3.0f}%' for x in r))
for m in M:
    show(m,rows(m))
    hi=lambda y:any(a>=3 for a,_ in y[1]) and min(q for a,q in y[1] if a>=3)>20000; lo=lambda y:all(q>20000 for _,q in y[1])
    show(m+', lowest BKN/OVC over 20,000 ft',rows(m,hi)); show(m+', no layer under 20,000 ft',rows(m,lo))
