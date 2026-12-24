"""What each station's place is like: distance to the nearest radar (not an airport one), how hilly, near the sea, near the border. Writes ../places.json.gz"""
import os,sys,json,gzip,glob,io,math,numpy as np,urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
H=os.path.dirname(os.path.abspath(__file__)); st={}
for f in glob.glob(H+"/../truth/*.json.gz"):
    for s in json.load(gzip.open(f))["stations"]: st[s["id"]]=(s["lat"],s["lon"],s["elev"])
Z=7; N=256*2**Z; X0,X1,Y0,Y1=18,41,42,56
def tile(a):
    x,y=a
    for k in range(4):
        try: b=urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png",timeout=30).read(); break
        except Exception as e: err=e
    else: raise err
    p=np.asarray(Image.open(io.BytesIO(b)).convert("RGB")).astype(np.float32); return x,y,p[...,0]*256+p[...,1]+p[...,2]/256-32768,len(b)
E=np.zeros(((Y1-Y0+1)*256,(X1-X0+1)*256),np.float32); tot=0
with ThreadPoolExecutor(8) as ex:
    for x,y,p,n in ex.map(tile,[(x,y) for x in range(X0,X1+1) for y in range(Y0,Y1+1)]): E[(y-Y0)*256:(y-Y0+1)*256,(x-X0)*256:(x-X0+1)*256]=p; tot+=n
print("elevation MB",tot/1e6)
S=json.load(open(H+"/../radars.json")); sa=np.array([[s[2],s[3],s[4]] for s in S],float)
def km(la,lo,A,B): return 12742*np.arcsin(np.sqrt(np.sin(np.radians(A-la)/2)**2+np.cos(np.radians(la))*np.cos(np.radians(A))*np.sin(np.radians(B-lo)/2)**2))
KA=4/3*6371.; el=math.radians(.5); out={}
for i,(la,lo,ev) in st.items():
    px=(lo+180)/360*N-X0*256; py=(1-math.log(math.tan(math.pi/4+math.radians(la)/2))/math.pi)/2*N-Y0*256; c=40075*math.cos(math.radians(la))/N
    def disc(r):
        k=int(r/c); a=E[max(0,int(py)-k):int(py)+k+1,max(0,int(px)-k):int(px)+k+1]; yy,xx=np.ogrid[:a.shape[0],:a.shape[1]]; return a[(yy-a.shape[0]//2)**2+(xx-a.shape[1]//2)**2<=k*k]
    r=np.maximum(disc(15),0); relief=float(np.percentile(r,98)-np.percentile(r,2)); sea=float((disc(40)<=0).mean())
    d=km(la,lo,sa[:,0],sa[:,1]); h=sa[:,2]/1000+KA*np.cos(el)/np.cos(el+d/KA)-KA; j=int(np.argmin(h))
    out[i]=dict(lat=la,lon=lo,elev=ev,radar_km=round(float(d.min()),1),radar=S[int(d.argmin())][0],beam_km=round(float(h[j]-ev/1000),2),relief=round(relief),sea=round(sea,2))
json.dump(out,gzip.open(H+"/../places.json.gz","wt"),separators=(",",":")); import collections
print(len(out),"places",collections.Counter("mountains" if o["relief"]>=500 else "hills" if o["relief"]>=200 else "flat" for o in out.values()),"distance",np.percentile([o["radar_km"] for o in out.values()],[10,50,90,99]),collections.Counter(min(4,int(o["radar_km"]//50)) for o in out.values()),"sea",sum(o["sea"]>.05 for o in out.values()))
