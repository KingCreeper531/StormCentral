"""Digital radial products of the normal radars (packet 16): read(bytes) -> levels by degree and gate, with what a level means."""
import struct,bz2,numpy as np
GATE={170:.25,172:.25,173:.25,174:.25,175:.25,176:.25,135:1.,134:1.,153:.25,154:.25,161:.25,177:.25,165:.25}
def read(b):
    i=b.index(b"\r\r\n",20)+3; m=b[i:]; code,=struct.unpack(">h",m[:2]); la,lo,ft=struct.unpack(">iih",m[20:30]); hw=struct.unpack(">60h",m[:120]); el=hw[29]/10; comp=hw[50]
    if comp==1: m=m[:120]+bz2.decompress(m[120:])
    p=struct.unpack(">I",m[108:112])[0]*2+16; pk,fb,ng,_,_,_,nr=struct.unpack(">7h",m[p:p+14]); p+=14
    if pk!=16: raise ValueError(pk)
    D=np.zeros((360 if nr<=370 else 720,ng),np.uint8); n360=D.shape[0]
    for r in range(nr):
        n,a,w=struct.unpack(">3h",m[p:p+6]); p+=6; q=np.frombuffer(m,np.uint8,min(n,ng),p); D[int(((a+w/2)/10%360)*n360/360)%n360,:len(q)]=q; p+=n+(n&1)
    scale,off=struct.unpack(">2f",m[60:68]); return dict(code=code,lat=la/1000,lon=lo/1000,h=ft*.3048/1000,el=el,D=D,first=fb,gate=GATE.get(code,.25),scale=scale,offset=off,thr=hw[30:46],hw=hw)
