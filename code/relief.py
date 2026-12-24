import sys,json,gzip,os,io,math,numpy as np; sys.path.insert(0,"code"); from net import *; from PIL import Image; from concurrent.futures import ThreadPoolExecutor
st={}
for p in os.listdir("truth"):
    for s in json.load(gzip.open("truth/"+p))["stations"]: st[s["id"]]=(s["lat"],s["lon"])
Z=7; N=256*2**Z; X0,X1,Y0,Y1=18,41,42,56
def tile(a):
    b=get(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{a[0]}/{a[1]}.png"); p=np.asarray(Image.open(io.BytesIO(b)).convert("RGB")).astype(np.float32); return a,p[...,0]*256+p[...,1]+p[...,2]/256-32768
E=np.zeros(((Y1-Y0+1)*256,(X1-X0+1)*256),np.float32)
with ThreadPoolExecutor(12) as ex:
    for (x,y),p in ex.map(tile,[(x,y) for x in range(X0,X1+1) for y in range(Y0,Y1+1)]): E[(y-Y0)*256:(y-Y0+1)*256,(x-X0)*256:(x-X0+1)*256]=p
o={}
for i,(la,lo) in st.items():
    px=(lo+180)/360*N-X0*256; py=(1-math.log(math.tan(math.pi/4+math.radians(la)/2))/math.pi)/2*N-Y0*256; c=40075*math.cos(math.radians(la))/N; k=int(15/c); a=np.maximum(E[max(0,int(py)-k):int(py)+k+1,max(0,int(px)-k):int(px)+k+1],0); yy,xx=np.ogrid[:a.shape[0],:a.shape[1]]; r=a[(yy-a.shape[0]//2)**2+(xx-a.shape[1]//2)**2<=k*k]; o[i]=round(float(np.percentile(r,98)-np.percentile(r,2)))
json.dump(o,open("data/relief.json","w")); print(len(o),"stations, mountains",sum(v>=500 for v in o.values()))
