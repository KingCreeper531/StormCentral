import json,math,os,sys,numpy as np,rasterio
exec(open('build.py').read().split("A=json.load")[0])
def one(name,lat,lon,u):
    with rasterio.open('/vsicurl/'+u) as src:
        for z,k in ((13,1),(14,2),(15,4),(16,5)):
            cx,cy=tile(lat,lon,z);x0,x1,y0,y1=cx-k,cx+k,cy-k,cy+k
            b=(bounds(z,x0,y0)[0],bounds(z,x0,y1)[1],bounds(z,x1,y0)[2],bounds(z,x0,y0)[3]);res=2*R/2**z/256
            with WarpedVRT(src,crs='EPSG:3857',resampling=Resampling.average,transform=rasterio.transform.from_origin(b[0],b[3],res,res),width=(x1-x0+1)*256,height=(y1-y0+1)*256) as v: h=v.read(1).astype(np.float64)
            bad=0
            for x in range(x0,x1+1):
                for y in range(y0,y1+1):
                    a=h[(y-y0)*256:(y-y0+1)*256,(x-x0)*256:(x-x0+1)*256]
                    if a.min()<-500: bad+=1;continue
                    p=f"tiles/lidar/{z}/{x}";os.makedirs(p,exist_ok=True);Image.fromarray(enc(a)).save(f"{p}/{y}.png")
            print(name,z,'missing',bad,flush=True)
one(*sys.argv[1:2],float(sys.argv[2]),float(sys.argv[3]),sys.argv[4])
