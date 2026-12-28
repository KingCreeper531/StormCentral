import json,glob,math,time,threading,queue,random
src=open('run.py').read().split("stop=False")[0].replace("P=json.load(open('places.json'));","");exec(src)
exec(open('cmp.py').read().split("stat=")[0].split("L[d['updated']]=d")[1])
def dist(x,y,r):
    k=math.cos(math.radians(y));best=9e9;at=None
    for i in range(len(r)-1):
        (x1,y1),(x2,y2)=r[i][:2],r[i+1][:2];X=(x2-x1)*k;Y=y2-y1;px=(x-x1)*k;py=y-y1;L=X*X+Y*Y;t=max(0,min(1,(px*X+py*Y)/L)) if L else 0;d=math.hypot(px-t*X,py-t*Y)*111320
        if d<best:best=d;at=(r[i][:2],r[i+1][:2])
    return best,at

def near(g,x,y):
    return inside(g,x,y) or any(dist(x,y,r)[0]<=5 for p in ([g['coordinates']] if g['type']=='Polygon' else g['coordinates']) for r in p)
random.seed(11);c,l,_=get(Q,30);T=[]
for f in l['features']:
    g=f['geometry']
    if not g:continue
    ring=(g['coordinates'] if g['type']=='Polygon' else g['coordinates'][0])[0]
    for _ in range(4):
        i=random.randrange(len(ring)-1);a,b=ring[i][:2],ring[i+1][:2];t=random.random();x=a[0]+(b[0]-a[0])*t;y=a[1]+(b[1]-a[1])*t
        dx,dy=(b[0]-a[0])*math.cos(math.radians(y)),b[1]-a[1];n=math.hypot(dx,dy) or 1
        for s in(1,-1):
            m=random.choice([60,200,600])/111000
            T.append((round(y+s*dx/n*m,3),round(x-s*dy/n*m/math.cos(math.radians(y)),3)))
print('outlines',sum(bool(f['geometry']) for f in l['features']),'points',len(T),flush=True)
q=queue.Queue();[q.put(t) for t in T];out=[]
def w():
    while True:
        try:y,x=q.get_nowait()
        except queue.Empty:return
        _,z,_=get(f'https://api.weather.gov/points/{y:g},{x:g}');c,d,s=get(Q+f'&point={y:.3f},{x:.3f}');zz=[((z or {}).get('properties') or {}).get(k) for k in('forecastZone','county','fireWeatherZone')];out.append((y,x,zz,c,d));time.sleep(.1)
W=[threading.Thread(target=w) for _ in range(6)];[t.start() for t in W];[t.join() for t in W]
c,l2,_=get(Q,30);ok=bad=hits=0;U={l['updated']:l,l2['updated']:l2}
for y,x,zz,c,d in out:
    if c!=200 or not d or d['updated'] not in U or not all(zz):
        continue
    mine={f['properties']['id'] for f in U[d['updated']]['features'] if (near(f['geometry'],x,y) if f['geometry'] else any(z in f['properties']['affectedZones'] for z in zz))}
    svc={f['properties']['id'] for f in d['features']};hits+=sum(bool(f['geometry']) for f in d['features'])
    if mine==svc:ok+=1
    else:
        bad+=1;ev={f['properties']['id']:(f['properties']['event'],bool(f['geometry'])) for f in U[d['updated']]['features']+d['features']};print('DIFF',y,x,'miss',[ev[i] for i in svc-mine],'extra',[ev[i] for i in mine-svc])
print('same',ok,'different',bad,'outlined alerts hit',hits,'not compared',len(out)-ok-bad,flush=True)
