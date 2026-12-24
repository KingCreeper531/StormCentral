import gzip, sys, collections; sys.path.insert(0,'.')
import trim as T
from pmtiles.reader import MmapSource, all_tiles
k0=T.keep
def k(m,z,l,p): return False if l=='buildings' and z>=14 else k0(m,z,l,p)
for f in('moore-okc','tampa','greensburg-ks','mayfield-ky','nyc-core'):
    o=b=n=0
    with open('../../samples/base/'+f+'.pmtiles','rb') as q:
        for i,((z,x,y),d) in enumerate(all_tiles(MmapSource(q))):
            if z<7 or (z>=14 and i%4): continue
            w=4 if z>=14 else 1; r=gzip.decompress(d); o+=w*len(d); T.keep=k0; b+=w*len(gzip.compress(T.trim(r,z,'B'),9)); T.keep=k; n+=w*len(gzip.compress(T.trim(r,z,'B'),9))
    print(f'{f:14s} zoom 7-15 {o/1e6:5.1f} MB | trimmed {100*b/o:.0f}% | and without its buildings from 14 {100*n/o:.0f}%')
