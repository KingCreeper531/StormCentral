import json,random,os,re,gzip,struct,io,math,sys,datetime as D,urllib.request as U
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
S3="https://noaa-mrms-pds.s3.amazonaws.com/"
get=lambda u:U.urlopen(U.Request(u,headers={"User-Agent":"weather-page-test"}),timeout=90).read()
r=random.Random(7); T=[D.datetime(2026,m,d,h,tzinfo=D.timezone.utc) for m in(1,4,7,10) for d in sorted(r.sample(range(1,30),5)) for h in(0,6,12,18)]
P=json.load(open("pairs.json")); out=json.load(open("radar.json")) if os.path.exists("radar.json") else {}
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
            y0,x0=(54.995-q[1])*100,(q[2]+129.995)*100; c=math.cos(math.radians(q[1])); v=[a+b*img[y,z] for y in range(int(y0)-3,int(y0)+5) for z in range(int(x0)-5,int(x0)+7) if math.hypot((y-y0)*1.112,(z-x0)*1.112*c)<=2]
            o[q[0]]=round(max(v),1)
        out[k]=[ks[-1][-24:-9],o]; json.dump(out,open("radar.json","w")); print(k,ks[-1][-24:-9],sum(v>=20 for v in o.values()),flush=True)
    except Exception as e: print(k,repr(e)[:120],flush=True)
print("DONE",len(out))
