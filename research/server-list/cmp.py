import json,glob,collections
D=json.load(open('res.json'));R=D['res'];L={}
for f in glob.glob('list-*.json'):
    d=json.load(open(f));L[d['updated']]=d
def inring(x,y,r):
    c=False;j=len(r)-1
    for i in range(len(r)):
        xi,yi=r[i][:2];xj,yj=r[j][:2]
        if (yi>y)!=(yj>y) and x<(xj-xi)*(y-yi)/(yj-yi)+xi:c=not c
        j=i
    return c
def inside(g,x,y):
    P=[g['coordinates']] if g['type']=='Polygon' else g['coordinates']
    return any(inring(x,y,p[0]) and not any(inring(x,y,h) for h in p[1:]) for p in P)
stat=collections.Counter();by=collections.defaultdict(collections.Counter);bad=[]
for r in R:
    k=r['k'];zones=[z for z in r['zones'] if z];c=by[k];c['n']+=1
    if r['code']!=200: c['service %s'%r['code']]+=1
    enough=r['zc']==200 and len(zones)>=(1 if r['type']=='marine' else 3)
    if r['code']==400: c['zones known though 400' if enough else 'and no zones']+=1;continue
    if r['code']!=200: bad.append(('NOANSWER',r));continue
    if not enough: c['zones not known (rule: fewer than 3)']+=1; c['..of those with alerts']+=bool(r['ids']); 
    l=L.get(r['updated']); 
    if not l: c['no such list']+=1;continue
    mine={};
    for f in l['features']:
        p=f['properties'];hit=inside(f['geometry'],r['lon'],r['lat']) if f['geometry'] else any(z in p['affectedZones'] for z in zones)
        if hit:mine[p['id']]=p
    svc=set(r['ids']);
    if svc:c['with alerts']+=1;stat['alerts']+=len(svc)
    miss=svc-set(mine);extra=set(mine)-svc
    if miss or extra: c['DIFF']+=1;bad.append((r,[r['ev'][m] for m in miss],[(mine[e]['event'],mine[e]['messageType'],mine[e]['ends'],mine[e]['expires']) for e in extra],enough,miss))
    else:c['same']+=1
for k,c in by.items():print(k,dict(c))
print(stat,'lists',list(L));print(sorted(collections.Counter(e for r in R for e in r['ev'].values()).items(),key=lambda x:-x[1])[:40])
for b in bad[:60]:
    if b[0]=='NOANSWER':print('noanswer',b[1]['k'],b[1]['code']);continue
    r=b[0];print(r['k'],r['name'],r['lat'],r['lon'],'type',r['type'],[z and z.split('/')[-1] for z in r['zones']],'MISS',b[1],'EXTRA',b[2],'zones ok',b[3])
s=sorted(r['sec'] for r in R if r['code']==200);print('service sec p50 %.2f p95 %.2f p99 %.2f max %.2f'%(s[len(s)//2],s[int(.95*len(s))],s[int(.99*len(s))],s[-1]))
