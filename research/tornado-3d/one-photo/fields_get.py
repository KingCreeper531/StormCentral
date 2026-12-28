"""Aerial photos of the U.S. Geological Survey (The National Map, public domain), put together. fields_get.py zoom latitude longitude tiles out.png"""
import math,sys,time,urllib.request as u,os,numpy as np,cv2
z,lat,lon,n,out=int(sys.argv[1]),float(sys.argv[2]),float(sys.argv[3]),int(sys.argv[4]),sys.argv[5]
s=2**z;X=int((lon+180)/360*s);Y=int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*s)
R=[]
for j in range(-n//2,n//2):
    r=[]
    for i in range(-n//2,n//2):
        f=f"{z}-{X+i}-{Y+j}.jpg"
        if not os.path.exists(f):
            q=u.Request(f"https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{Y+j}/{X+i}",headers={'User-Agent':'StormCentralResearch/1.0 (https://app.stormcentralwx.com)'})
            open(f,'wb').write(u.urlopen(q,timeout=20).read()); time.sleep(.1)
        r.append(cv2.imread(f))
    R.append(np.hstack(r))
m=np.vstack(R);cv2.imwrite(out,m);print(m.shape, 156543.034*math.cos(math.radians(lat))/s,'m/px')
