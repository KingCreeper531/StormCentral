# size of the map from zoom 7 to 15 under each zoom-6 square that touches the lower 48 (dry runs only)
import json, math, re, subprocess, time
from shapely.geometry import shape, box
g=shape(json.load(open('lower48.geojson'))); U='https://build.protomaps.com/20261223.pmtiles'
lon=lambda x:x/64*360-180; lat=lambda y:math.degrees(math.atan(math.sinh(math.pi*(1-2*y/64))))
R=[]; t0=time.time()
for x in range(8,24):
    for y in range(18,30):
        b=(lon(x)+1e-4,lat(y+1)+1e-4,lon(x+1)-1e-4,lat(y)-1e-4)
        if not g.intersects(box(*b)): continue
        o=subprocess.run(['nice','./bin/pmtiles','extract',U,'/tmp/x.pmtiles','--dry-run','--minzoom=7','--bbox='+','.join(f'{v:.4f}' for v in b)],capture_output=True,text=True); m=re.search(r'archive size of ([\d.]+) (\w+)',o.stdout+o.stderr)
        if not m: print(x,y,(o.stdout+o.stderr)[-200:]); continue
        mb=float(m[1])*{'GB':1000,'MB':1,'kB':.001,'B':0}[m[2]]; R.append((mb,x,y,round(sum(b[::2])/2,1),round(sum(b[1::2])/2,1)))
R.sort(reverse=True); print(len(R),'pieces, sum',round(sum(r[0] for r in R)/1000,1),'GB, over 512 MB:',sum(r[0]>512 for r in R),'time',round(time.time()-t0),'s'); print(R[:14]); print('median',R[len(R)//2])
