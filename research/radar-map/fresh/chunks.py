"""Raw pieces still being scanned (Level II chunks) against the finished Level III low scans: which is there first, and by how much, for every bit of the circle?
python3 chunks.py <minutes back> KFFC KTLX ...   -> chunks.json"""
import sys,os,re,json,bz2,struct,datetime as dt,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../t"); from s3 import get,ls,CH,L3,ktime
from concurrent.futures import ThreadPoolExecutor
E=dt.datetime(1970,1,1); sec=lambda d:(d-E).total_seconds()
def radials(b,first):
    """(time s, azimuth, elevation number, elevation angle, has REF, has VEL) of each radial in a chunk"""
    out=[]; p=24 if first else 0
    while p+4<=len(b):
        n=abs(struct.unpack(">i",b[p:p+4])[0]); d=b[p+4:p+4+n]; p+=4+n
        if d[:2]!=b"BZ": continue
        m=bz2.decompress(d); q=0
        while q+28<=len(m):
            size,ch,ty=struct.unpack(">HBB",m[q+12:q+16])
            if ty==31:
                h=q+28; ms,day,an,az=struct.unpack(">IHHf",m[h+4:h+16]); cr,sp,elnum,cut,el=struct.unpack(">BBBBf",m[h+20:h+28]); nb,=struct.unpack(">H",m[h+30:h+32]); pt=struct.unpack(f">{nb}I",m[h+32:h+32+4*nb])
                names=[m[h+x+1:h+x+4] for x in pt if x]; out.append((day*86400-86400+ms/1000,az,elnum,el,b"REF" in names,b"VEL" in names)); q+=12+size*2
            elif ty==0 and size==0: q+=2432
            else: q+=2432
    return out
def one(c,back):
    now=dt.datetime.utcnow(); vols=[]
    pr=ls(CH,c+"/",delim="/")
    def head(p):
        r=ls(CH,p); return r
    # the volumes of the last while: numbers go round to 999, so look at every folder's first file name's time via a listing of the last ones
    nums=sorted(int(p.split("/")[1]) for p in pr); 
    with ThreadPoolExecutor(6) as ex:
        # find the newest folder by bisecting over the listing of a few
        probe=list(ex.map(lambda n:(n,(ls(CH,f"{c}/{n}/") or [None])[0]),nums[::max(1,len(nums)//24)]))
        best=max((x for x in probe if x[1]),key=lambda x:x[1][1]); i=nums.index(best[0]); step=max(1,len(nums)//24)
        cand=[nums[k%len(nums)] for k in range(i-14,i+step+1)]; L=list(ex.map(lambda n:(n,ls(CH,f"{c}/{n}/")),dict.fromkeys(cand)))
    L=[(n,r) for n,r in L if r and (now-r[0][1]).total_seconds()<back*60 and r[-1][0].endswith("-E")]
    res=[]
    for n,r in sorted(L,key=lambda x:x[1][0][1]):
        r=sorted(r,key=lambda x:int(x[0].split("-")[-2]))
        with ThreadPoolExecutor(6) as ex: B=list(ex.map(lambda x:get(CH+"/"+x[0]),r))
        for (k,m,s),b in zip(r,B):
            R=radials(b,k.endswith("-S"))
            for e in sorted({x[2] for x in R}):
                q=[x for x in R if x[2]==e]; res.append(dict(vol=n,key=k,put=sec(m),cut=e,el=round(float(np.median([x[3] for x in q])),2),ref=q[0][4],vel=q[0][5],t0=min(x[0] for x in q),t1=max(x[0] for x in q),az0=q[0][1],az1=q[-1][1],n=len(q),bytes=s))
    t=now-dt.timedelta(minutes=back+10); l3=[]
    for p in ("N0B","N1B","NAB"):
        for h in sorted({f"{x:%Y_%m_%d_%H}" for x in (t,now,t+dt.timedelta(hours=1))}): l3+=[(p,sec(ktime(k)),sec(m),s) for k,m,s in ls(L3,f"{c[1:]}_{p}_{h}")]
    return dict(pieces=res,l3=sorted(set(l3)))
if __name__=="__main__":
    back=float(sys.argv[1]); f=H+"/chunks.json"; O=json.load(open(f)) if os.path.exists(f) else {}
    for c in sys.argv[2:]:
        try: o=O[c]=one(c,back)
        except Exception as e: print(c,"failed",repr(e)); continue
        low=[x for x in o["pieces"] if x["el"]<0.7]; print(c,len(o["pieces"]),"pieces, volumes",len({x["vol"] for x in o["pieces"]}),"low",len(low),"N0B",sum(x[0]=="N0B" for x in o["l3"]),flush=True); json.dump(O,open(f,"w"))
