"""Rotation against tornado reports. python3 tor_score.py practice near wide nearNA"""
import sys
sys.path.insert(0,'.')
import json,gzip,os,numpy as np
C=[c for c in json.load(open("../data/cases.json")) if c["kind"]=="tornado"]; Z=dict(np.load("../data/noaa_cases.npz")); AREAS=np.array([.1,.2,.5,1,2,4])/100
def field(c,name):
    if "*" in name:
        r=1.
        for x in name.split("*"): r=r*field(c,x)
        return r
    if name.startswith("noaa"): return np.maximum(np.nan_to_num(Z[c["id"]+("|RotationTrackML60min" if name=="noaaML" else "|RotationTrack60min")]),0)
    n=[round((c["box"][2]+.2)/.005),round((c["box"][3]+.2)/.005)]; return np.frombuffer(gzip.open(f"../data/rot/{c['id']}.{name}.gz").read(),np.uint8).reshape(n).astype(np.float32)/5
def near(f,c,la,lo,km):
    n,w,_,_=c["box"]; y=(n+.1-la)/.005; x=(lo-w+.1)/.005; ry=km/.556; rx=ry/np.cos(np.radians(la)); a=f[max(0,int(y-ry)):int(y+ry)+1,max(0,int(x-rx)):int(x+rx)+1]; return float(a.max()) if a.size else 0.
def compare(which,names,km=4,areas=AREAS):
    import area
    cs=[c for c in C if which in("all",c["set"]) and all(x.startswith("noaa") or os.path.exists(f"../data/rot/{c['id']}.{x}.gz") for n in names for x in n.split("*"))]; print(len(cs),"cases",sum(len(c["tor"]) for c in cs),"tornado reports, within",km,"km"); D={}
    for n in ["noaa","noaaML"]+names: F=[field(c,n) for c in cs]; D[n]=area.prep([f[20:-20,20:-20] for f in F],[np.array([near(f,c,t[1],t[2],km) for t in c["tor"]]) for f,c in zip(F,cs)])
    return area.table(D,list(D),"noaa",areas,len(cs))
if __name__=="__main__": compare(sys.argv[1],sys.argv[2:])
