"""Hail against storm reports. python3 hail_score.py practice name1 name2 ...   (names of ../data/sw/<case>.<name>.gz; 'noaa' is always in)"""
import sys
sys.path.insert(0,".")
import json,gzip,os,numpy as np
C=[c for c in json.load(open("../data/cases.json")) if c["kind"]=="hail"]; Z=dict(np.load("../data/noaa_cases.npz"))
AREAS=np.array([.5,1,2,3,5,8])/100
def mesh(s): return 2.54*np.sqrt(np.maximum(s,0))
VARS=("shi","vil","t50","t30","t18","comp"); L3V=("water","waterbest","density","densitybest","top","topbest")
def field(c,name):
    """hail size in mm on 0.01 deg cells, 0.1 deg around the box"""
    if "*" in name:
        r=1.
        for x in name.split("*"): r=r*np.maximum(field(c,x),0)
        return r
    if name=="noaa": return np.maximum(np.nan_to_num(Z[c["id"]+"|MESH_Max_60min"]),0)
    n,*v=name.split(":"); v=v[0] if v else "shi"; p=f"../data/sw/{c['id']}.{n}.gz"
    a=np.frombuffer(gzip.open(p).read(),"<f4").reshape(6,-1); r=int(round((c["box"][2]+.2)/.01)); w=int(round((c["box"][3]+.2)/.01)); f=a[(L3V if n=='l3' else VARS).index(v)]; k=int(round((f.size/(r*w))**.5)); f=f.reshape(r*k,w*k)
    if k>1: f=f.reshape(r,k,w,k).max((1,3))
    return mesh(f) if v=="shi" else np.nan_to_num(f)
def reps(c,least=1.0): return [r for r in c["hail"] if r[3]>=least]
def near(f,c,la,lo,km):
    n,w,_,_=c["box"]; y=(n+.1-la)/.01; x=(lo-w+.1)/.01; ry=km/1.112; rx=ry/np.cos(np.radians(la)); y0,y1=max(0,int(y-ry)),int(y+ry)+1; x0,x1=max(0,int(x-rx)),int(x+rx)+1; return float(f[y0:y1,x0:x1].max()) if f[y0:y1,x0:x1].size else 0.
def have(name,c):
    if "*" in name: return all(have(x,c) for x in name.split("*"))
    return name=="noaa" or os.path.exists(f"../data/sw/{c['id']}.{name.split(':')[0]}.gz")
def curves(cs,name,km=3,least=1.0):
    F=[field(c,name)[10:-10,10:-10] for c in cs]; full=[field(c,name) for c in cs]; V=[np.array([near(f,c,r[1],r[2],km) for r in reps(c,least)]) for f,c in zip(full,cs)]; return F,V
def compare(which,names,km=3,least=1.0):
    import area
    cs=[c for c in C if c["set"]==which and all(have(n,c) for n in names)]; print(f"{len(cs)} cases, {sum(len(reps(c,least)) for c in cs)} reports of {least} inch and more, within {km} km"); D={n:area.prep(*curves(cs,n,km,least)) for n in ["noaa"]+names}; g=np.concatenate([[x[3]*25.4 for x in reps(c,.75)] for c in cs])
    def size(n):
        if ":" in n or "*" in n: return ""
        sz=np.concatenate([np.array([near(field(c,n),c,x[1],x[2],5) for x in reps(c,.75)]) for c in cs]); return f" | size: corr {np.corrcoef(sz,g)[0,1]:.2f}, error {np.abs(sz-g).mean():.1f} mm, shows {sz.mean():.0f} for {g.mean():.0f}"
    return area.table(D,["noaa"]+names,"noaa",AREAS,len(cs),size)
if __name__=="__main__": compare(sys.argv[1],sys.argv[2:])
