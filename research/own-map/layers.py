# share of each layer and of other-language names in real tiles of a cut, by zoom
import sys, gzip, collections, json
from pmtiles.reader import Reader, MmapSource, all_tiles
import mapbox_vector_tile.Mapbox.vector_tile_pb2 as pb
def sizes(path):
    out=collections.defaultdict(lambda: collections.Counter()); n=collections.Counter(); gz=collections.Counter(); mx=collections.Counter()
    with open(path,'rb') as f:
        src=MmapSource(f)
        for (z,x,y),d in all_tiles(src):
            raw=gzip.decompress(d); n[z]+=1; gz[z]+=len(d); mx[z]=max(mx[z],len(d))
            t=pb.tile(); t.ParseFromString(raw)
            for l in t.layers:
                out[z][l.name]+=l.ByteSize()
    return out,n,gz,mx
out,n,gz,mx=sizes(sys.argv[1])
print(sys.argv[1])
names=['earth','landcover','landuse','water','boundaries','roads','buildings','pois','places']
print('z   tiles  avgKB maxKB | raw share % '+' '.join(f'{x[:9]:>9}' for x in names))
for z in sorted(n):
    tot=sum(out[z].values()) or 1
    print(f'{z:2d} {n[z]:6d} {gz[z]/n[z]/1000:7.1f} {mx[z]/1000:6.0f} |             '+' '.join(f'{100*out[z][x]/tot:9.1f}' for x in names))
