"""terrarium zoom 8 -> data/valley/dem.npy (web mercator pixels, metres), US 48"""
import urllib.request,io,math,numpy as np,concurrent.futures as cf,os
from PIL import Image
Z=8;N=2**Z;x0,x1=int((180-126)/360*N),int((180-66)/360*N);ty=lambda la:int((1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*N);y0,y1=ty(50.2),ty(24)
def one(p):
    x,y=p;f=f'data/valley/tiles/{x}_{y}.png'
    if not os.path.exists(f):
        for k in range(5):
            try:b=urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png',timeout=60).read();open(f,'wb').write(b);break
            except Exception as e:err=e
        else:raise err
    a=np.asarray(Image.open(f).convert('RGB')).astype('f4');return x,y,a[...,0]*256+a[...,1]+a[...,2]/256-32768
os.makedirs('data/valley/tiles',exist_ok=True);D=np.zeros(((y1-y0+1)*256,(x1-x0+1)*256),'f4')
with cf.ThreadPoolExecutor(24) as ex:
    for x,y,a in ex.map(one,[(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)]):D[(y-y0)*256:(y-y0+1)*256,(x-x0)*256:(x-x0+1)*256]=a
np.save('data/valley/dem.npy',D);np.save('data/valley/dem_org.npy',np.array([x0,y0,Z]));print(D.shape,D.min(),D.max())
