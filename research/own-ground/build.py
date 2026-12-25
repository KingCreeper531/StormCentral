# tiles of USGS 1/3 arc-second (today's edition) as terrarium PNG, z13 and z14, around each area
import json,math,os,sys,time,numpy as np,rasterio
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from rasterio.windows import from_bounds
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',GDAL_HTTP_MULTIRANGE='YES',GDAL_HTTP_MERGE_CONSECUTIVE_RANGES='YES')
R=20037508.342789244
def tile(lat,lon,z):
    n=2**z;r=math.radians(lat);return int((lon+180)/360*n),int((1-math.asinh(math.tan(r))/math.pi)/2*n)
def bounds(z,x,y):
    s=2*R/2**z;return -R+x*s,R-(y+1)*s,-R+(x+1)*s,R-y*s
def enc(h):
    v=np.round((h+32768)*256).astype(np.int64);return np.dstack([v>>16,(v>>8)&255,v&255]).astype(np.uint8)
def main(name,lat,lon):
    n,w=math.ceil(lat),math.ceil(-lon)
    u=f"/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/n{n:02d}w{w:03d}/USGS_13_n{n:02d}w{w:03d}.tif"
    with rasterio.open(u) as src:
        for z,k in ((12,4),(13,6),(14,9)):
            cx,cy=tile(lat,lon,z)
            x0,x1,y0,y1=cx-k,cx+k,cy-k,cy+k
            b=(bounds(z,x0,y0)[0],bounds(z,x0,y1)[1],bounds(z,x1,y0)[2],bounds(z,x0,y0)[3])
            res=2*R/2**z/256
            with WarpedVRT(src,crs='EPSG:3857',resampling=Resampling.bilinear if z>13 else Resampling.average,transform=rasterio.transform.from_origin(b[0],b[3],res,res),width=(x1-x0+1)*256,height=(y1-y0+1)*256) as v:
                h=v.read(1).astype(np.float64)
            for x in range(x0,x1+1):
                for y in range(y0,y1+1):
                    a=h[(y-y0)*256:(y-y0+1)*256,(x-x0)*256:(x-x0+1)*256]
                    if a.min()<-500: continue
                    p=f"tiles/new10/{z}/{x}";os.makedirs(p,exist_ok=True);Image.fromarray(enc(a)).save(f"{p}/{y}.png")
    print(name,'ok',flush=True)
A=json.load(open('areas.json'))
with ThreadPoolExecutor(5) as ex: list(ex.map(lambda i:main(i[0],*i[1]),A.items()))
