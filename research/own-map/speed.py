# same tiles: CARTO's address vs a byte range in the world file (on Cloudflare). One kept-open HTTP/2 connection each, 6 at a time like a browser.
import json, math, random, subprocess, urllib.request, sys, statistics as st
from pmtiles.tile import deserialize_header, deserialize_directory, find_tile, zxy_to_tileid
U='https://build.protomaps.com/20261223.pmtiles'; C='https://tiles.basemaps.cartocdn.com/v/20261118-01/vectortiles/carto.streets/v2'
def rng(a,n):
    r=urllib.request.Request(U,headers={'Range':f'bytes={a}-{a+n-1}','User-Agent':'pmtiles-sample/1.0'})
    with urllib.request.urlopen(r,timeout=60) as f: return f.read()
h0=rng(0,16384); H=deserialize_header(h0[:127]); root=deserialize_directory(h0[H['root_offset']:H['root_offset']+H['root_length']]); cache={}
def where(z,x,y):
    t=zxy_to_tileid(z,x,y); d=root
    for _ in range(4):
        e=find_tile(d,t)
        if e is None: return None
        if e.run_length: return H['tile_data_offset']+e.offset,e.length
        if e.offset not in cache: cache[e.offset]=deserialize_directory(rng(H['leaf_directory_offset']+e.offset,e.length))
        d=cache[e.offset]
def tile(lat,lon,z):
    n=2**z; x=int((lon+180)/360*n); y=int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n); return x,y
random.seed(7); sets={}
def pick(name,box,zs,n):
    s=[]; seen=set()
    while len(s)<n:
        z=random.choice(zs); x,y=tile(random.uniform(box[1],box[3]),random.uniform(box[0],box[2]),z)
        if (z,x,y) in seen: continue
        seen.add((z,x,y)); w=where(z,x,y)
        if w: s.append((z,x,y,*w))
    sets[name]=s
pick('states z4-7',(-110,28,-75,46),[5,6,7],24)
pick('city z12-15',(-97.75,35.1,-97.25,35.6),[12,13,14,15],36)
pick('rural z11-15',(-102,37.5,-96,42),[11,12,13,14,15],36)
json.dump(sets,open('speed-sets.json','w'))
def run(items,kind):
    # curl --parallel, http2, max 6 at once
    args=['curl','-s','--http2','--parallel','--parallel-max','6','-w','%{time_starttransfer} %{time_total} %{size_download} %{http_code} %{num_connects} %{time_appconnect}\n']
    for i,(z,x,y,o,l) in enumerate(items):
        if kind=='carto': args+=['-H','Accept-Encoding: gzip','-H','Origin: https://example.com','-o','/dev/null',f'{C}/{z}/{x}/{y}.mvt']
        else: args+=['-H','Origin: https://example.com','-r',f'{o}-{o+l-1}','-o','/dev/null',U]
        args+=['--next','-s','--http2','-w','%{time_starttransfer} %{time_total} %{size_download} %{http_code} %{num_connects} %{time_appconnect}\n'] if False else []
    if kind=='pm':
        # -r is global in one curl call, so one call per tile group isn't possible: use a config with next
        cfg=[]
        for i,(z,x,y,o,l) in enumerate(items):
            cfg+=[f'url = "{U}"',f'range = "{o}-{o+l-1}"','output = "/dev/null"','silent','http2','header = "Origin: https://example.com"','write-out = "%{time_starttransfer} %{time_total} %{size_download} %{http_code} %{num_connects} %{time_appconnect}\\n"']
            if i<len(items)-1: cfg.append('next')
        open('cfg.txt','w').write('parallel\nparallel-max = 6\n'+'\n'.join(cfg)); args=['curl','-K','cfg.txt']
    out=subprocess.run(args,capture_output=True,text=True).stdout.split('\n')
    return [tuple(map(float,o.split())) for o in out if o.strip()]
for name,s in sets.items():
    for rep in (1,2):
        for kind in ('carto','pm'):
            r=run(s,kind); f=sorted(1000*x[0] for x in r); ok=sum(x[3] in(200,206) for x in r)
            print(f'{name:13s} round {rep} {kind:5s} n={len(r)} ok={ok} first byte ms: median {st.median(f):4.0f} p90 {f[int(.9*len(f))-1]:4.0f} max {f[-1]:4.0f} | kB {sum(x[2] for x in r)/1e3:6.0f} | connections {sum(x[4] for x in r):.0f}')
