"""The low beam goes round twice (rain first, then wind). Is the rain in the second round as good? python3 second.py"""
import json,struct,bz2,sys,os,time,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../t"); from s3 import get,CH; from concurrent.futures import ThreadPoolExecutor
O=json.load(open(H+"/chunks.json"))
def ref(b,first):
    out=[]; p=24 if first else 0
    while p+4<=len(b):
        n=abs(struct.unpack(">i",b[p:p+4])[0]); d=b[p+4:p+4+n]; p+=4+n
        if d[:2]!=b"BZ": continue
        m=bz2.decompress(d); q=0
        while q+28<=len(m):
            size,ch,ty=struct.unpack(">HBB",m[q+12:q+16])
            if ty!=31: q+=2432; continue
            h=q+28; az,=struct.unpack(">f",m[h+12:h+16]); el=m[h+22]; nb,=struct.unpack(">H",m[h+30:h+32])
            for x in struct.unpack(f">{nb}I",m[h+32:h+32+4*nb]):
                if x and m[h+x+1:h+x+4]==b"REF":
                    ng,fg,gs=struct.unpack(">HHH",m[h+x+8:h+x+14]); sc,of=struct.unpack(">ff",m[h+x+20:h+x+28]); v=np.frombuffer(m,np.uint8,ng,h+x+28).astype(np.float32); out.append((el,az,fg,gs,np.where(v>1,(v-of)/sc,np.where(v==1,np.nan,-99))))
            q+=12+size*2
    return out
res=[]
for c in "KJAX KMXX KVWX KOHX KGRR KLWX KMPX KRLX KFFC KTLH".split():
    v=sorted({x["vol"] for x in O[c]["pieces"]})[-2]; P=[x for x in O[c]["pieces"] if x["vol"]==v and x["cut"] in(1,2)]; K=sorted({x["key"] for x in P}); t=time.process_time()
    with ThreadPoolExecutor(6) as ex: B=list(ex.map(lambda k:get(CH+"/"+k),K))
    R=sum([ref(b,k.endswith("-S")) for k,b in zip(K,B)],[]); A={1:np.full((720,1800),np.nan),2:np.full((720,1800),np.nan)}
    for el,az,fg,gs,z in R:
        if el in A: 
            i0=int(round((fg-2125)/250)); r=int(az*2)%720; n=min(1800,len(z)); A[el][r,:n]=z[:n]; G=(fg,gs,len(z))
    a,b=A[1],A[2]; g=2.125+.25*np.arange(1800); o=[c,G]
    for lo,hi in((10,100),(100,200),(200,300)):
        k=(g>=lo)&(g<hi); x,y=a[:,k],b[:,k]; m=x>=20; have=np.isfinite(y)&(y>0); d=(y-x)[m&have]; o.append((int(m.sum()),round(100*float((m&have).sum()/max(1,m.sum())),1),round(float(np.median(d)),2) if d.size>50 else None,round(float(np.abs(d).mean()),2) if d.size>50 else None))
    print(o[0],"range",G,"| 10-100, 100-200, 200-300 km: gates with 20+ dBZ, % with a value in the second round, middle difference, mean size of it:",o[2:],"unpack %.1f s"%(time.process_time()-t),flush=True)
