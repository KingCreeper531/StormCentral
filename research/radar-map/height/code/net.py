"""Reads an airport radar's own storm tops (product 41): a grid of 4 km squares around it, thousands of feet in steps of 5."""
import struct,sys,os,numpy as np; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from s3 import *
def read(b):
    i=b.index(b"\r\r\n",20)+3; m=b[i:]; code,=struct.unpack(">h",m[:2]); la,lo,ft=struct.unpack(">iih",m[20:30]); thr=struct.unpack(">16H",m[60:92]); day,sec=struct.unpack(">HI",m[40:46])
    p=struct.unpack(">I",m[108:112])[0]*2; assert struct.unpack(">h",m[p:p+2])[0]==-1; p+=16; pk,=struct.unpack(">H",m[p:p+2]); assert pk in(0xBA07,0xBA0F),hex(pk)
    x0,y0,sx,_,sy,_,rows,_=struct.unpack(">8h",m[p+6:p+22]); p+=22; G=[]
    for r in range(rows):
        n,=struct.unpack(">h",m[p:p+2]); p+=2; row=[]
        for q in m[p:p+n]: row+=[q&15]*(q>>4)
        G.append(row); p+=n
    w=max(map(len,G)); return dict(code=code,lat=la/1000,lon=lo/1000,h=ft*.3048/1000,time=dt.datetime(1970,1,1)+dt.timedelta(days=day-1,seconds=sec),lv=np.array([r+[0]*(w-len(r)) for r in G],np.uint8),thr=thr,at=(x0,y0,sx,sy))
if __name__=="__main__":
    a=ls(L3,sys.argv[1]); print(len(a),a[0]); d=read(get(L3+"/"+a[len(a)//2][0])); print({k:v for k,v in d.items() if k!="lv"},d["lv"].shape,np.bincount(d["lv"].ravel())); print("thr",[(t>>8,t&255) for t in d["thr"]]); print("\n".join("".join("%x"%c if c else "." for c in r) for r in d["lv"][::2]))
