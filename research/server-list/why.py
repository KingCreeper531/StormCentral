import json,math
src=open('run.py').read().split("stop=False")[0].replace("P=json.load(open('places.json'));","");exec(src)
exec(open('cmp.py').read().split("stat=")[0].split("L[d['updated']]=d")[1])
c,l,_=get(Q,30);print(l['updated'])
def dist(x,y,r):
    k=math.cos(math.radians(y));best=9e9;at=None
    for i in range(len(r)-1):
        (x1,y1),(x2,y2)=r[i][:2],r[i+1][:2];X=(x2-x1)*k;Y=y2-y1;px=(x-x1)*k;py=y-y1;L=X*X+Y*Y;t=max(0,min(1,(px*X+py*Y)/L)) if L else 0;d=math.hypot(px-t*X,py-t*Y)*111320
        if d<best:best=d;at=(r[i][:2],r[i+1][:2])
    return best,at
for y,x in((18.106,-66.062),(39.945,-74.737),(31.903,-82.071)):
    c,d,_=get(Q+f'&point={y:.3f},{x:.3f}');svc={f['properties']['id'] for f in d['features']}
    for f in l['features']:
        g=f['geometry']
        if g:
            R=(g['coordinates'] if g['type']=='Polygon' else g['coordinates'][0])[0];m,at=dist(x,y,R)
            if m<2000 or inside(g,x,y): print(y,x,f['properties']['event'],'inside by us',inside(g,x,y),'service says',f['properties']['id'] in svc,'distance to line %.2f m'%m,at)
    for dy in(-.0005,.0005):
        pass
