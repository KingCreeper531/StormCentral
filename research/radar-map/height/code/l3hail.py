"""Hail from the small ready-made files alone: water in the column (DVL) and storm tops (EET), hour maximum. python3 l3hail.py practice|exam -> ../data/sw/<case>.l3.gz (6 layers: water max, water of the best radar, water/top max, water/top best, top max, top best)"""
import sys,json,gzip,os,math; sys.path.insert(0,"."); from s3 import *; import l3p,struct,numpy as np
from concurrent.futures import ThreadPoolExecutor
C=[c for c in json.load(open("../data/cases.json")) if c["kind"]=="hail"]; RS=json.load(open("../../stick/radars.json"))
def f16(h): h&=0xffff; s=-1 if h>>15 else 1; e=h>>10&31; f=h&1023; return s*2*f/1024 if e==0 else s*2**(e-16)*(1+f/1024)
def water(b):
    d=l3p.read(b); i=b.index(b"\r\r\n",20)+3; hw=struct.unpack(">60h",b[i:i+120]); ls_,lo,start,gs,go=f16(hw[30]),f16(hw[31]),hw[32],f16(hw[33]),f16(hw[34]); N=d["D"].astype(float); v=np.where(N<2,0,np.where(N<start,(N-lo)/ls_,np.exp((N-go)/gs))); return d,np.clip(v,0,80)
def polar(la0,lo0,LA,LO):
    p1=math.radians(la0); p2=np.radians(LA); dl=np.radians(LO-lo0); a=np.sin((p2-p1)/2)**2+math.cos(p1)*np.cos(p2)*np.sin(dl/2)**2; return 12742*np.arcsin(np.sqrt(a)),(np.degrees(np.arctan2(np.sin(dl)*np.cos(p2),math.cos(p1)*np.sin(p2)-math.sin(p1)*np.cos(p2)*np.cos(dl)))+360)%360
tm=lambda k:dt.datetime.strptime(k[-19:],"%Y_%m_%d_%H_%M_%S")
def case(c):
    n,w,h,wd=c["box"]; T=dt.datetime.strptime(c["hour"][:13],"%Y-%m-%dT%H"); R=int(round((h+.2)/.01)),int(round((wd+.2)/.01)); la=n+.1-(np.arange(R[0])+.5)*.01; lo=w-.1+(np.arange(R[1])+.5)*.01; LO,LA=np.meshgrid(lo,la); near=[]
    for r in RS:
        D,A=polar(r[2],r[3],LA,LO)
        if D.min()<140: near.append((r[0][1:],D,A.astype(int)%360))
    M=np.zeros((6,*R),np.float32); best=np.full(R,1e9)
    for s,D,A in near: best=np.minimum(best,np.where(D<20,300+D,D))
    def rad(q):
        s,D,A=q; k={p:sorted((tm(k),k) for hh in(T-dt.timedelta(hours=1),T,T+dt.timedelta(hours=1)) for k,m,z in ls(L3,f"{s}_{p}_{hh:%Y_%m_%d_%H}")) for p in("DVL","EET")}; out=np.zeros((3,*R),np.float32)
        for t,key in k["DVL"]:
            if not(T-dt.timedelta(minutes=5)<=t<=T+dt.timedelta(minutes=57)): continue
            try: d,v=water(get(L3+"/"+key))
            except Exception: continue
            e=min(k["EET"],key=lambda x:abs(x[0]-t),default=None); top=None
            if e and abs((e[0]-t).total_seconds())<200:
                try: x=l3p.read(get(L3+"/"+e[1]))["D"].astype(int)&127; top=np.where(x>1,x-2,0)
                except Exception: pass
            g=D.astype(int); V=np.where(g<v.shape[1],v[A,np.clip(g,0,v.shape[1]-1)],0); E=np.where(g<top.shape[1],top[A,np.clip(g,0,top.shape[1]-1)],0) if top is not None else np.zeros(R)
            out[0]=np.maximum(out[0],V); out[1]=np.maximum(out[1],np.where(E>=10,V/np.maximum(E,1)*3.28,0)); out[2]=np.maximum(out[2],E)
        return out
    with ThreadPoolExecutor(4) as ex:
        for (s,D,A),o in zip(near,ex.map(rad,near)):
            b=np.where(D<20,300+D,D)<=best+1e-6
            for i in range(3): M[2*i]=np.maximum(M[2*i],o[i]); M[2*i+1]=np.where(b,o[i],M[2*i+1])
    os.makedirs("../data/sw",exist_ok=True); gzip.open(f"../data/sw/{c['id']}.l3.gz","wb",1).write(M.astype("<f4").tobytes()); print(c["id"],len(near),"radars",M.max((1,2)).round(1),flush=True)
if __name__=="__main__":
    for c in C:
        if c["set"]==sys.argv[1] and not os.path.exists(f"../data/sw/{c['id']}.l3.gz"): case(c)
