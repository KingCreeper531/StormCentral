import sys, json, gzip, time, urllib.request
from pmtiles.tile import deserialize_header
url=sys.argv[1]
def rng(a,n):
    t=time.time()
    r=urllib.request.Request(url,headers={'Range':f'bytes={a}-{a+n-1}','User-Agent':'pmtiles-sample/1.0'})
    with urllib.request.urlopen(r,timeout=60) as f:
        d=f.read(); return d,dict(f.headers),f.status,time.time()-t
d,h,s,t=rng(0,16384)
print(s,round(t,2),{k:v for k,v in h.items()})
H=deserialize_header(d[:127]); print(json.dumps({k:str(v) for k,v in H.items()},indent=0))
m,_,_,t=rng(H['metadata_offset'],H['metadata_length'])
m=json.loads(gzip.decompress(m)); 
json.dump(m,open(sys.argv[2],'w'),indent=1)
print({k:(v if len(str(v))<400 else '...') for k,v in m.items()})
for l in m['vector_layers']: print(l['id'],l.get('minzoom'),l.get('maxzoom'),list(l['fields'])[:60])
