# what one screen loads: tiles of a phone (390x780) and a desktop (1440x900) at the app's usual zooms, now and trimmed
import gzip, math, sys, json
sys.path.insert(0,'.')
from trim import trim
import speed_lib as sl
def cover(lat,lon,zoom,w,h):
    z=min(15,int(zoom)); s=512*2**(zoom-z); n=2**z; cx=(lon+180)/360*n; cy=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n
    return [(z,x,y) for x in range(math.floor(cx-w/2/s),math.floor(cx+w/2/s)+1) for y in range(math.floor(cy-h/2/s),math.floor(cy+h/2/s)+1)]
for name,lat,lon in(('Oklahoma City',35.4,-97.5),('Tampa',27.95,-82.45),('Atlanta',33.75,-84.39)):
    for dev,w,h in(('phone',390,780),('desktop',1440,900)):
        for zoom in(4.5,6.5,7.5,9.5,12.5,15.5):
            now=a=b=0; T=cover(lat,lon,zoom,w,h)
            for z,x,y in T:
                q=sl.where(z,x,y)
                if not q: continue
                d=sl.rng(*q); now+=len(d); r=gzip.decompress(d); a+=len(gzip.compress(trim(r,z,'A'),9)); b+=len(gzip.compress(trim(r,z,'B'),9))
            print(f'{name:14s} {dev:8s} zoom {zoom:4.1f} tiles {len(T):2d} now {now/1e3:6.0f} kB | same look {a/1e3:6.0f} | weather {b/1e3:6.0f} ({100*b/now:.0f}%)',flush=True)
