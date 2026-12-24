import json, gzip, random, collections, urllib.request, concurrent.futures as cf, sys
import numpy as np, shapely
from shapely.geometry import shape
from pmtiles.tile import deserialize_header, deserialize_directory, zxy_to_tileid, tileid_to_zxy
import mapbox_vector_tile.Mapbox.vector_tile_pb2 as pb
V='https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-12-16.0/'
def rng(f,a,n):
    r=urllib.request.Request(V+f,headers={'Range':f'bytes={a}-{a+n-1}'})
    for i in range(4):
        try:
            with urllib.request.urlopen(r,timeout=90) as q: return q.read()
        except Exception as e:
            if i==3: raise
def hilbert_xy(ids,z):  # vectorised tile id -> x,y at one zoom
    base=((1<<(2*z))-1)//3; t=(ids-base).astype(np.int64); x=np.zeros_like(t); y=np.zeros_like(t); s=1
    while s<(1<<z):
        rx=1&(t//2); ry=1&(t^rx)
        m=(ry==0); f=m&(rx==1); x2=np.where(f,s-1-x,x); y2=np.where(f,s-1-y,y); x,y=np.where(m,y2,x2),np.where(m,x2,y2)
        x=x+s*rx; y=y+s*ry; t=t//4; s*=2
    return x,y
assert all(tileid_to_zxy(int(i))[1:]==tuple(int(v[0]) for v in hilbert_xy(np.array([i]),14)) for i in ((4**14-1)//3+random.randrange(4**14) for _ in range(200)))
lo,hi=(4**14-1)//3,(4**15-1)//3
def entries(f,box):
    h=rng(f,0,16384); H=deserialize_header(h[:127]); root=deserialize_directory(h[127:127+H['root_length']]); n=0; ids=[];ln=[];of=[]
    tiles=None
    # which leaf dirs can touch the US: test the box's z6 cells
    want=set()
    for x in range(8,21):
        for y in range(20,29): 
            z=6; a=zxy_to_tileid(14,x<<8,y<<8); b=min(zxy_to_tileid(14,(x<<8)+dx,(y<<8)+dy) for dx in(0,255) for dy in(0,255)); want.add((b,b+65536))
    rs=[e for e in root]; need=[]
    for i,e in enumerate(rs):
        end=rs[i+1].tile_id if i+1<len(rs) else hi
        if e.run_length==0 and any(e.tile_id<b and end>a for a,b in want): need.append(e)
    def get(e): return deserialize_directory(rng(f,H['leaf_directory_offset']+e.offset,e.length)),e.length
    with cf.ThreadPoolExecutor(4) as ex:
        for d,l in ex.map(get,need):
            n+=l
            for e in d:
                if lo<=e.tile_id<hi: ids.append(e.tile_id);ln.append(e.length);of.append(e.offset+H['tile_data_offset'])
    print(f,'leaf dirs',len(need),'of',len(rs),round(n/1e6,1),'MB; z14 entries',len(ids))
    return np.array(ids),np.array(ln),np.array(of)
a=entries('addresses.pmtiles',None); b=entries('buildings.pmtiles',None)
np.savez('cover.npz',ai=a[0],al=a[1],ao=a[2],bi=b[0],bl=b[1])
S=json.load(open('states.json'))['features']
def ll(ids):
    x,y=hilbert_xy(ids,14); n=2**14; return (x+.5)/n*360-180, np.degrees(np.arctan(np.sinh(np.pi*(1-2*(y+.5)/n))))
bx,by=ll(b[0]); ax,ay=ll(a[0]); asize=dict(zip(a[0].tolist(),a[1].tolist())); has=np.array([asize.get(i,0) for i in b[0].tolist()])
rows=[]; inus=np.zeros(len(a[0]),bool)
for s in S:
    if s['id'] in('02','15','60','66','69','72','78'): continue
    g=shape(s['geometry']).buffer(0); shapely.prepare(g); m=shapely.contains_xy(g,bx,by); big=m&(b[1]>2000); inus|=shapely.contains_xy(g,ax,ay)
    rows.append((s['properties']['name'],int(big.sum()),100*(has[big]>0).mean(),100*b[1][big&(has>0)].sum()/b[1][big].sum(),has[m].sum()/1e6,b[1][m].sum()/1e6))
rows.sort(key=lambda r:r[3])
print('state: built-up tiles (over 2 kB of buildings), % of them with any address, % weighted by buildings, address MB, building MB')
for r in rows: print(f'{r[0]:22s} {r[1]:6d} {r[2]:5.0f}% {r[3]:5.0f}% {r[4]:7.0f} {r[5]:7.0f}')
idx=np.where(inus)[0]; random.seed(3); np.random.seed(3); p=a[1][idx]/a[1][idx].sum(); pick=np.random.choice(idx,220,replace=False,p=p)
lic=collections.Counter(); ds=collections.Counter(); tot=0
def one(i):
    t=pb.tile(); t.ParseFromString(gzip.decompress(rng('addresses.pmtiles',int(a[2][i]),int(a[1][i])))); c=collections.Counter()
    for l in t.layers:
        ks=list(l.keys); si=ks.index('sources') if 'sources' in ks else -1
        for f in l.features:
            for j in range(0,len(f.tags),2):
                if f.tags[j]==si: c[l.values[f.tags[j+1]].string_value]+=1
    return c
with cf.ThreadPoolExecutor(4) as ex:
    for c in ex.map(one,pick):
        for s,n in c.items():
            for q in json.loads(s): lic[q.get('license')]+=n; ds[(q.get('dataset'),q.get('license'))]+=n; tot+=n
print('license share in 220 random US tiles (more addresses = more likely picked), addresses',tot)
for k,v in lic.most_common(): print(f'  {k}: {100*v/tot:.1f}%')
for k,v in ds.most_common(25): print('  ',k,v)
