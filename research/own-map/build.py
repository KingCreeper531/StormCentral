# our own small map: Moore/OKC and Mayfield, trimmed, plus Overture's buildings and house numbers in a second file
import gzip, sys, time, json
sys.path.insert(0,'.')
from trim import trim; from ovtrim_lib import cut
from pmtiles.reader import MmapSource, all_tiles, Reader
from pmtiles.writer import write
from pmtiles.tile import zxy_to_tileid, TileType, Compression
import mapbox_vector_tile.Mapbox.vector_tile_pb2 as pb
S='../../samples/base/'
def hdr(z0,z1,b): return {'tile_type':TileType.MVT,'tile_compression':Compression.GZIP,'min_zoom':z0,'max_zoom':z1,'min_lon_e7':int(b[0]*1e7),'min_lat_e7':int(b[1]*1e7),'max_lon_e7':int(b[2]*1e7),'max_lat_e7':int(b[3]*1e7),'center_zoom':z0,'center_lon_e7':int(b[0]*1e7),'center_lat_e7':int(b[1]*1e7)}
T={}
for f in('greensburg-ks','mayfield-ky','moore-okc'):
    with open(S+f+'.pmtiles','rb') as q:
        for zxy,d in all_tiles(MmapSource(q)): T[zxy]=d
t=time.time(); n0=n1=0
with write(S+'ours-base.pmtiles') as w:
    for k in sorted(T,key=lambda k:zxy_to_tileid(*k)):
        d=gzip.compress(trim(gzip.decompress(T[k]),k[0],'B'),9); n0+=len(T[k]); n1+=len(d); w.write_tile(zxy_to_tileid(*k),d)
    w.finalize(hdr(0,15,(-100,34,-88,38)),{'vector_layers':[{'id':x,'fields':{}} for x in('landuse','water','boundaries','roads','buildings','pois','places')],'attribution':'© OpenStreetMap'})
print(len(T),'tiles',round(n0/1e6,1),'->',round(n1/1e6,1),'MB in',round(time.time()-t),'s')
D={}
for k in('moore','mayfield'):
    for kind,f in(('b','ov-bld-'),('a','ov-addr-')):
        with open(S+f+k+'.pmtiles','rb') as q:
            for zxy,d in all_tiles(MmapSource(q)):
                if zxy[0]==14: D[zxy]=D.get(zxy,b'')+cut(gzip.decompress(d),kind,False)[0]
with write(S+'ours-detail.pmtiles') as w:
    for k in sorted(D,key=lambda k:zxy_to_tileid(*k)): w.write_tile(zxy_to_tileid(*k),gzip.compress(D[k],9))
    w.finalize(hdr(14,14,(-100,34,-88,38)),{'vector_layers':[{'id':'buildings','fields':{}},{'id':'addr','fields':{}}],'attribution':'© Overture'})
print('detail tiles',len(D),sum(len(gzip.compress(v,9)) for v in D.values())/1e6,'MB')
