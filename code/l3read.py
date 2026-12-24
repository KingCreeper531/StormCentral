"""Small reader for digital reflectivity scans, normal radars (N0B ...) and airport radars (TZ0, TZL): read(bytes) -> dict; sample(d,lat,lon) -> dBZ (-99 nothing, nan out of reach)"""
import struct,bz2,math,numpy as np
KA=4/3*6371.; GATE={153:.25,94:1.,180:.15,186:.3,181:.15,182:.15}
def f16(v):
    s=-1 if v>>15 else 1; e=(v>>10)&31; m=v&1023; return s*(2**(e-16)*(1+m/1024) if e else m/512.)
def read(b):
    i=b.index(b"\r\r\n",20)+3; m=b[i:]; code,=struct.unpack(">h",m[:2]); la,lo,ft=struct.unpack(">iih",m[20:30]); el=struct.unpack(">h",m[58:60])[0]/10
    thr=struct.unpack(">16h",m[60:92]); comp,=struct.unpack(">h",m[100:102]); day,sec=struct.unpack(">HI",m[40:46])
    if comp==1: m=m[:120]+bz2.decompress(m[120:])
    p=struct.unpack(">I",m[108:112])[0]*2+16; pk,fb,ng,_,_,_,nr=struct.unpack(">7h",m[p:p+14]); assert pk==16,(code,pk); p+=14
    D=np.zeros((nr,ng),np.uint8); az=np.zeros(nr); wd=np.zeros(nr)
    for r in range(nr): n,a,w=struct.unpack(">3h",m[p:p+6]); az[r]=a/10; wd[r]=w/10; p+=6; q=np.frombuffer(m,np.uint8,min(n,ng),p); D[r,:len(q)]=q; p+=n+(n&1)
    lo_=thr[0]/10; st=thr[1]/10; tab=lo_+(np.arange(256)-2)*st; tab[:2]=-99; lut=np.full(3600,-1)
    if code==161: sc,of=struct.unpack('>ff',m[60:68]); tab=(np.arange(256)-of)/sc; tab[:2]=np.nan
    for r in range(nr):
        for k in range(int(round(az[r]*10)),int(round((az[r]+wd[r])*10))): lut[k%3600]=r
    return dict(code=code,lat=la/1000,lon=lo/1000,h=ft*.3048/1000,el=el,D=D,lut=lut,tab=tab,first=fb,gate=GATE.get(code,.25),time=(day,sec))
def polar(d,lat,lon):
    p1,p2=math.radians(d["lat"]),np.radians(lat); dl=np.radians(lon-d["lon"]); a=np.sin((p2-p1)/2)**2+math.cos(p1)*np.cos(p2)*np.sin(dl/2)**2; k=2*6371*np.arcsin(np.sqrt(a))
    return k,(np.degrees(np.arctan2(np.sin(dl)*np.cos(p2),math.cos(p1)*np.sin(p2)-math.sin(p1)*np.cos(p2)*np.cos(dl)))+360)%360
def sample(d,lat,lon):
    k,az=polar(d,lat,lon); phi=k/KA; sl=KA*np.sin(phi)/np.cos(math.radians(d["el"])+phi); g=np.floor(sl/d["gate"]).astype(int)-d["first"]; r=d["lut"][(az*10).astype(int)%3600]; ok=(g>=0)&(g<d["D"].shape[1])&(r>=0)
    return np.where(ok,d["tab"][d["D"][np.where(ok,r,0),np.clip(g,0,d["D"].shape[1]-1)]],np.nan)
