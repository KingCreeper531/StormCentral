"""Heights of 0 and -20 C (km above sea level) from HRRR's analysis, every 0.1 deg, the MRMS area. env.py YYYYmmddHH ... -> ../data/env_<hour>.bin (float32, 2 x 350 x 700)"""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from s3 import *
import numpy as np,eccodes as ec
D=os.path.dirname(os.path.abspath(__file__))+"/../data/"
_ij=None
def lambert(la,lo):                      # HRRR's grid: Lambert, 38.5 N, 262.5 E, 3 km, 1799 x 1059
    R=6371229.; p=np.radians(38.5); n=np.sin(p); f=np.cos(p)*np.tan(np.pi/4+p/2)**n/n
    def xy(a,o): r=R*f/np.tan(np.pi/4+np.radians(a)/2)**n; t=n*np.radians((o-262.5+540)%360-180); return r*np.sin(t),R*f/np.tan(np.pi/4+p/2)**n-r*np.cos(t)
    x0,y0=xy(21.138123,237.280472); x,y=xy(la,lo); return (x-x0)/3000,(y-y0)/3000
def fields(h,pats,f="wrfsfcf00"):
    t=dt.datetime.strptime(h,"%Y%m%d%H"); u=f"{HR}/hrrr.{t:%Y%m%d}/conus/hrrr.t{t:%H}z.{f}.grib2"
    ix=[l.split(":") for l in get(u+".idx").decode().splitlines()]; out=[]
    for p in pats:
        i=[k for k,l in enumerate(ix) if p in ":".join(l[3:5])]
        if not i: out.append(None); continue
        i=i[0]; a=int(ix[i][1]); b=int(ix[i+1][1])-1 if i+1<len(ix) else ""; m=get(u,h={"Range":f"bytes={a}-{b}"}); g=ec.codes_new_from_message(m); v=ec.codes_get_values(g).reshape(1059,1799); ec.codes_release(g); out.append(v)
    return out
def grid(v):
    global _ij
    if _ij is None:
        la=55-(np.arange(350)+.5)*.1; lo=-130+(np.arange(700)+.5)*.1; LO,LA=np.meshgrid(lo,la); i,j=lambert(LA,LO); _ij=np.clip(np.round(j).astype(int),0,1058),np.clip(np.round(i).astype(int),0,1798)
    return v[_ij].astype(np.float32)
def env(h):
    p=f"{D}env_{h}.bin"
    if not os.path.exists(p):
        a,b=fields(h,["HGT:0C isotherm","HGT:253 K level"]); np.stack([grid(a),grid(b)]).astype("<f4").__truediv__(1000).astype("<f4").tofile(p)
    return np.fromfile(p,"<f4").reshape(2,350,700)
if __name__=="__main__":
    for h in sys.argv[1:]:
        e=env(h); print(h,"0C km",np.percentile(e[0],[1,50,99]).round(2),"-20C",np.percentile(e[1],[1,50,99]).round(2),"KY 0C/-20C",e[:,int((55-37)/.1),int((130-84)/.1)])
