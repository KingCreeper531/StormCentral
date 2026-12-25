import json,random,os,re,gzip,struct,io,math,sys,datetime as D,urllib.request as U
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
S3="https://noaa-mrms-pds.s3.amazonaws.com/"
get=lambda u:U.urlopen(U.Request(u,headers={"User-Agent":"weather-page-test"}),timeout=90).read()
P=json.load(open("pairs.json")); W={}; old={D.datetime.fromtimestamp(t,D.timezone.utc).date() for t in map(int,json.load(open("radar.json")))}
for a,_,_ in P:
    for m in(1,4,7,10):
        if not os.path.exists(f"g/{a[0]}-{m}.json"): continue
        h=json.load(open(f"g/{a[0]}-{m}.json"))["hourly"]
        for t,c,mm in zip(h["time"],h["weather_code"],h["precipitation"]):
            d=D.datetime.fromtimestamp(t,D.timezone.utc)
            if c is not None and mm is not None and c>=51 and mm>=.1 and d.date() not in old and d.day<30: W.setdefault((m,t),[]).append((a[0],c,mm))
r=random.Random(11); T=[t for m in(1,4,7,10) for t in r.sample(sorted(t for q,t in W if q==m),75)]
print(len(W),"hours to draw from,",sum(len(W[q]) for q in W if q[1] in set(T)),"cases drawn",flush=True); r.shuffle(T); T=[D.datetime.fromtimestamp(t,D.timezone.utc) for t in T]
out=json.load(open("noecho.json")) if os.path.exists("noecho.json") else {}
sg=lambda b,n:(lambda v,t:-(v&(t-1)) if v&t else v)(int.from_bytes(b,"big"),1<<(8*n-1))
def packed(b):
    p=16
    while b[p:p+4]!=b"7777":
        n,s=struct.unpack(">IB",b[p:p+5])
        if s==3: la,lo=struct.unpack(">II",b[p+46:p+54]); print("grid",la,lo,struct.unpack(">II",b[p+30:p+38])) if not out else None; assert abs(la-54995000)<20 and abs(lo-230005000)<20,(la,lo)
        elif s==5: R=struct.unpack(">f",b[p+11:p+15])[0]; E=sg(b[p+15:p+17],2); Q=sg(b[p+17:p+19],2)
        elif s==7: return np.asarray(Image.open(io.BytesIO(b[p+5:p+n]))).astype(np.int64),R*10.**-Q,2.**E*10.**-Q
        p+=n
for t in T:
    k=str(int(t.timestamp()))
    if k in out: continue
    try:
        p=t-D.timedelta(minutes=5); x=get(f"{S3}?list-type=2&prefix=CONUS/MergedBaseReflectivityQC_00.50/{p:%Y%m%d}/MRMS_MergedBaseReflectivityQC_00.50_{p:%Y%m%d-%H}").decode()
        ks=[q for q in re.findall(r"<Key>([^<]+)</Key>",x) if re.search(r"-(\d{6})\.",q)[1]<=f"{p:%H%M%S}"]
        img,a,b=packed(gzip.decompress(get(S3+ks[-1]))); o={}
        for q,_,_ in P:
            y0,x0=(54.995-q[1])*100,(q[2]+129.995)*100; c=math.cos(math.radians(q[1])); v=[(math.hypot((y-y0)*1.112,(z-x0)*1.112*c),a+b*img[y,z]) for y in range(int(y0)-10,int(y0)+12) for z in range(int(x0)-14,int(x0)+16)]
            o[q[0]]=[round(max(x for d,x in v if d<=n),1) for n in(2,10)]+[round(min(x for d,x in v if d<=2),1)]
        out[k]=[ks[-1][-24:-9],o]; json.dump(out,open("noecho.json","w")); print(k,ks[-1][-24:-9],sum(v[0]>=20 for v in o.values()),flush=True)
    except Exception as e: print(k,repr(e)[:120],flush=True)
print("DONE",len(out))
