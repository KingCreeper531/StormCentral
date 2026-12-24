# the zoomed-out part of the map: how big trimmed, from the real world cut (every tile to z5, one in 6 at z6)
import gzip, collections, sys
sys.path.insert(0,'.')
from trim import trim
from pmtiles.reader import MmapSource, all_tiles
O=collections.Counter();A=collections.Counter();B=collections.Counter();N=collections.Counter();mx=collections.Counter()
with open('../../samples/base/world-z6.pmtiles','rb') as f:
    for i,((z,x,y),d) in enumerate(all_tiles(MmapSource(f))):
        if z==6 and i%6: continue
        r=gzip.decompress(d); N[z]+=1;O[z]+=len(d); b=len(gzip.compress(trim(r,z,'B'),9)); B[z]+=b; A[z]+=len(gzip.compress(trim(r,z,'A'),9)); mx[z]=max(mx[z],b)
for z in sorted(N): print(z,N[z],f'now {O[z]/1e6:.2f} MB  A {A[z]/1e6:.2f} ({100*A[z]/O[z]:.0f}%)  B {B[z]/1e6:.2f} ({100*B[z]/O[z]:.0f}%)  biggest B tile {mx[z]/1e3:.0f} kB')
