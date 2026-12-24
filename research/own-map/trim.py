# What the tiles would weigh with only what's drawn. A: same look as today's CARTO style. B: weather style.
import sys, gzip, collections
from pmtiles.reader import MmapSource, all_tiles
import mapbox_vector_tile.Mapbox.vector_tile_pb2 as pb
GREEN={'wood','forest','grass','park','meadow','scrub','garden','recreation_ground','village_green','allotments','grassland','golf_course','pitch','national_park','nature_reserve'}
KEEPF={'kind','kind_detail','min_zoom','name','name2','name3','name:en','name:es','capital','population_rank','population','iata','addr_housenumber','height','min_height','layer','is_bridge','is_tunnel','is_link','network','ref','shield_text','elevation','sort_rank'}
POI={'stadium','cemetery','attraction','park','water','aerodrome','peak'}
def keep(mode,z,l,p):
    k=p.get('kind'); d=p.get('kind_detail')
    if l in('landcover','earth'): return False
    if l=='landuse':
        if mode=='A':
            if k=='national_park': return z>=9
            if k=='nature_reserve': return True
            if k=='residential': return z>=6
            if k in('cemetery','stadium'): return True
            if k=='pedestrian': return z>=15
            return k in GREEN and z>=7
        if k in('park','national_park','nature_reserve','forest','wood','golf_course','cemetery','stadium','aerodrome','runway','airfield','military'): return z>=11
        if k=='residential': return z>=9 and z<=12
        return k in GREEN and z>=13
    if l=='roads':
        if k in('path',): return z>=15
        if mode=='B' and k=='rail': return z>=11
        return k in('highway','major_road','minor_road','other','rail','aeroway','path') and not (k=='rail' and z<13 and mode=='A')
    if l=='pois':
        if mode=='A': return k in POI and (z>=15 or k in('aerodrome','peak'))
        return k in POI|{'hospital','school','college','university','fire_station','police','nursing_home','clinic','townhall','library'}
    if l=='water': return True
    if l=='buildings': return z>=(13 if mode=='A' else 14)
    return True
SID={}
def val(v):
    for f,x in v.ListFields(): return x
def trim(raw,z,mode):
    t=pb.tile(); t.ParseFromString(raw); o=pb.tile()
    for l in t.layers:
        ks=list(l.keys); vs=[val(v) for v in l.values]; n=o.layers.add(); n.name=l.name; n.version=l.version; n.extent=l.extent
        kd={}; vd={}; any_=False
        for f in l.features:
            tg=f.tags; p={ks[tg[i]]:vs[tg[i+1]] for i in range(0,len(tg),2)}
            if not keep(mode,z,l.name,p): continue
            any_=True; g=n.features.add(); g.type=f.type
            if f.HasField('id') and False: g.id=f.id
            g.geometry.extend(f.geometry)
            for i in range(0,len(tg),2):
                k=ks[tg[i]]
                if k not in KEEPF: continue
                if l.name in('water',) and k in('sort_rank',): continue
                if k=='name:en' and p.get('name')==p['name:en']: continue
                if k=='name:es' and p.get('name')==p['name:es']: continue
                if l.name=='landuse' and k!='kind': continue
                if k not in kd: kd[k]=len(kd); n.keys.append(k)
                vk=(type(vs[tg[i+1]]).__name__,vs[tg[i+1]])
                if vk not in vd: vd[vk]=len(vd); n.values.add().CopyFrom(l.values[tg[i+1]])
                g.tags.extend([kd[k],vd[vk]])
        if not any_: del o.layers[-1]
    return o.SerializeToString()
if __name__=='__main__':
    A=collections.Counter();B=collections.Counter();O=collections.Counter();N=collections.Counter(); C=collections.Counter()
    with open(sys.argv[1],'rb') as f:
        for i,((z,x,y),d) in enumerate(all_tiles(MmapSource(f))):
            if z>=14 and i%3: continue
            raw=gzip.decompress(d); N[z]+=1; O[z]+=len(d)
            A[z]+=len(gzip.compress(trim(raw,z,'A'),9)); B[z]+=len(gzip.compress(trim(raw,z,'B'),9))
    print(sys.argv[1]); print(' z tiles  now KB |  A KB  (%) |  B KB  (%)')
    for z in sorted(N): print(f'{z:2d} {N[z]:5d} {O[z]/N[z]/1e3:7.1f} | {A[z]/N[z]/1e3:6.1f} {100*A[z]/O[z]:3.0f}% | {B[z]/N[z]/1e3:6.1f} {100*B[z]/O[z]:3.0f}%')
