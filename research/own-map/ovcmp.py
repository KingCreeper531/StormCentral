import gzip, json, collections, sys, math
from pmtiles.reader import MmapSource, all_tiles
import mapbox_vector_tile.Mapbox.vector_tile_pb2 as pb
def val(v):
    for f,x in v.ListFields(): return x
S='../../samples/base/'
def feats(path,z0,layer,box=None):
    """features whose first point is inside its own tile (no buffer copies) and inside box"""
    with open(S+path,'rb') as f:
        for (z,x,y),d in all_tiles(MmapSource(f)):
            if z!=z0: continue
            t=pb.tile(); t.ParseFromString(gzip.decompress(d))
            for l in t.layers:
                if l.name!=layer: continue
                ks=list(l.keys); vs=[val(v) for v in l.values]
                for q in l.features:
                    zz=lambda n:(n>>1)^-(n&1)
                    px,py=zz(q.geometry[1]),zz(q.geometry[2]); e=l.extent
                    if not(0<=px<e and 0<=py<e): continue
                    n=2**z; lon=(x+px/e)/n*360-180; lat=math.degrees(math.atan(math.sinh(math.pi*(1-2*(y+py/e)/n))))
                    if box and not(box[0]<=lon<=box[2] and box[1]<=lat<=box[3]): continue
                    yield {ks[q.tags[i]]:vs[q.tags[i+1]] for i in range(0,len(q.tags),2)},lon,lat,q
B={'moore':((-97.52,35.30,-97.42,35.37),'moore-okc'),'mayfield':((-88.70,36.70,-88.58,36.78),'mayfield-ky'),'greensburg':((-99.36,37.56,-99.22,37.64),'greensburg-ks'),'tampa':((-82.50,27.93,-82.44,27.99),'tampa')}
for k,(b,pm) in B.items():
    osm=list(feats(pm+'.pmtiles',15,'buildings',b)); ob=[p for p,*_ in osm if p.get('kind')!='building_part' and 'addr_housenumber' not in p or p.get('height')]; polys=sum(1 for *_,q in osm if q.type==3); num=sum(1 for p,*_ in osm if 'addr_housenumber' in p)
    ov=list(feats(f'ov-bld-{k}.pmtiles',14,'building',b)); src=collections.Counter(p.get('@geometry_source') for p,*_ in ov); h=sum(1 for p,*_ in ov if 'height' in p); cl=collections.Counter(p.get('class') for p,*_ in ov)
    ad=list(feats(f'ov-addr-{k}.pmtiles',14,'address',b)); 
    ls=collections.Counter(); 
    for p,*_ in ad[:20000]:
        for s in json.loads(p.get('sources','[]')): ls[(s.get('dataset'),s.get('license'))]+=1
    print(f'{k:10s} OSM(Protomaps z15): polygons {polys}, with house number {num} | Overture buildings {len(ov)} {dict(src.most_common(4))} height on {h} | class {cl.most_common(4)} | Overture addresses {len(ad)}'); print('    ',ls.most_common(5)); 
    if ad: print('     sample',{x:ad[0][0].get(x) for x in ('number','unit','street','postcode','postal_city','sources')})
    if ov: print('     sample',{a:str(c)[:160] for a,c in ov[0][0].items()})
