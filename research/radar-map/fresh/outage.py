"""How often was NOAA's map (bucket) late or missing, and how often the radar files ours is made of? python3 outage.py mrms <days> | l3 <days>"""
import sys,os,re,json,datetime as dt,urllib.parse
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../t"); from s3 import get,MR,L3,ktime
from concurrent.futures import ThreadPoolExecutor
def lsall(b,prefix):
    out=[];tok=None
    while True:
        q={"list-type":"2","max-keys":"1000","prefix":prefix}
        if tok:q["continuation-token"]=tok
        x=get(b+"/?"+urllib.parse.urlencode(q)).decode()
        out+=[(k,dt.datetime.strptime(m[:19],"%Y-%m-%dT%H:%M:%S"),int(s)) for k,m,s in re.findall(r"<Key>([^<]+)</Key><LastModified>([^<]+)</LastModified>.*?<Size>(\d+)</Size>",x)]
        m=re.search(r"<NextContinuationToken>([^<]+)<",x)
        if not m: return out
        tok=m.group(1)
E=dt.datetime(1970,1,1); s=lambda d:int((d-E).total_seconds())
end=dt.datetime.utcnow().replace(hour=0,minute=0,second=0,microsecond=0); N=int(sys.argv[2])
if sys.argv[1]=="mrms":
    P={"base":"MergedBaseReflectivityQC_00.50","hsr":"SeamlessHSR_00.00"}
    def one(a):
        p,d=a; r=lsall(MR,f"CONUS/{P[p]}/{d:%Y%m%d}/"); return p,d,[(s(dt.datetime.strptime(re.search(r"_(\d{8}-\d{6})\.",k).group(1),"%Y%m%d-%H%M%S")),s(m),z) for k,m,z in r]
    J=[(p,end-dt.timedelta(days=i)) for p in P for i in range(N,-1,-1)]
    with ThreadPoolExecutor(4) as ex: R=list(ex.map(one,J))
    o={p:sorted(sum([r for q,d,r in R if q==p],[])) for p in P}; json.dump(o,open(H+"/outage_mrms.json","w")); print({p:len(v) for p,v in o.items()})
else:
    S=[x[0][1:] for x in json.load(open(H+"/../stick/radars.json"))]
    def one(a):
        c,d=a; return c,[(s(ktime(k)),s(m)) for k,m,z in lsall(L3,f"{c}_N0B_{d:%Y_%m_%d}_")]
    J=[(c,end-dt.timedelta(days=i)) for i in range(N,-1,-1) for c in S]
    with ThreadPoolExecutor(6) as ex: R=list(ex.map(one,J))
    o={c:sorted(sum([r for q,r in R if q==c],[])) for c in S}; json.dump(o,open(H+"/outage_l3.json","w")); print(len(o),sum(map(len,o.values())))
