"""Shared: load a test hour, sample scans, move them."""
import os,json,glob,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); RE=6371.0088; KA=4/3*RE; NN=23
class Ev:
    def __init__(s,p):
        z=np.load(p); s.m=json.loads(str(z["meta"])); s.id=s.m["ev"]["id"]; s.scans=s.m["scans"]; s.tz=s.m["tdwr"]
        for i,x in enumerate(s.scans): x["v"]=z["s%d"%i]; x["i"]=i
        for i,x in enumerate(s.tz): x["v"]=z["t%d"%i]; x["lat"]=s.m["lat"]; x["lon"]=s.m["lon"]
        s.noaa=s.m["noaa"]
        for i,x in enumerate(s.noaa): x["v"]=z["n%d"%i]
        s.sites=sorted({x["site"] for x in s.scans})
    def of(s,site): return sorted([x for x in s.scans if x["site"]==site],key=lambda x:x["t"])
def events(which=None):
    for p in sorted(glob.glob(H+"/ev/*.npz")):      # one at a time: all together take 1.5 GB
        if which is not None and json.loads(str(np.load(p,allow_pickle=True)["meta"]))["ev"]["set"]!=which: continue
        yield Ev(p)
def db(l): return np.where(l==255,np.nan,np.where(l<2,-99.,(l.astype(np.float32)-2)/2-32))
def polar(d,lat,lon):
    p1=np.radians(d["lat"]); p2=np.radians(lat); dl=np.radians(lon-d["lon"]); a=np.sin((p2-p1)/2)**2+np.cos(p1)*np.cos(p2)*np.sin(dl/2)**2; k=2*RE*np.arcsin(np.sqrt(a))
    return k,np.degrees(np.arctan2(np.sin(dl)*np.cos(p2),np.cos(p1)*np.sin(p2)-np.sin(p1)*np.cos(p2)*np.cos(dl)))%360
def gates(d,k,az):
    phi=k/KA; sl=KA*np.sin(phi)/np.cos(np.radians(d["el"])+phi); g=np.floor((sl-d["first"])/d["gate"]).astype(int); r=np.floor(az*2).astype(int)%720; h,w=d["v"].shape; ok=(g>=0)&(g<w); return np.where(ok,d["v"][r,np.clip(g,0,w-1)],255)
def at_xy(d,x,y):
    """level at x km east, y km north of the radar (flat, good to 0.3 km at 200 km)"""
    return gates(d,np.hypot(x,y),np.degrees(np.arctan2(x,y))%360)
def height(d,k): return d["h"]+KA*np.cos(np.radians(d["el"]))/np.cos(np.radians(d["el"])+k/KA)-KA
def smooth(L,guess,km=25.,pull=.1):
    """field of arrows from raw ones [east,north,trust]"""
    L=np.array(L,np.float32).reshape(NN,NN,3); r=np.arange(NN); w=np.exp(-((r[:,None]-r[None])*20.)**2/2/km**2); q=L[...,2]; S=w@q@w+pull; return np.stack([(w@(q*L[...,c])@w+pull*guess[c])/S for c in(0,1)],-1)
def look(F,x,y):
    """arrow at x,y km from the radar"""
    i=np.clip(x/20+11,0,NN-1.001); j=np.clip(11-y/20,0,NN-1.001); a=np.floor(i).astype(int); b=np.floor(j).astype(int); u=(i-a)[...,None]; v=(j-b)[...,None]; return (F[b,a]*(1-u)+F[b,a+1]*u)*(1-v)+(F[b+1,a]*(1-u)+F[b+1,a+1]*u)*v
def motion(s,way,km=25.,pull=.1):
    """the motion known when scan s came: None, an arrow or a field"""
    m=s["motion"].get("old")
    if way=="stay" or not m: return None
    g=m["v5"] or m["v20"]
    if way=="build": return m["v20"] and np.array(m["v20"][:2])
    if way=="one": return g and np.array(g[:2])
    if not g or "local" not in m: return g and np.array(g[:2])
    F=smooth(m["local"],g[:2],km,pull)
    if way=="field2" and "local2" in m: F=(F+smooth(m["local2"],g[:2],km,pull))/2
    return F
def back(M,x,y,dt):
    """where the echo that is at x,y after dt seconds was at the scan"""
    if M is None: return x,y
    if M.ndim==1: return x-M[0]*dt/1000,y-M[1]*dt/1000
    v=look(M,x,y); v=look(M,x-v[...,0]*dt/2000,y-v[...,1]*dt/2000); return x-v[...,0]*dt/1000,y-v[...,1]*dt/1000
# cells of 1 km, one every 2 km, out to 190 km, each the middle of 4 samples
_a=np.arange(-189.,190,2.); GX,GY=np.meshgrid(_a,_a); RR=np.hypot(GX,GY)
def field(s,M=None,dt=0,X=GX,Y=GY):
    o=0;n=0
    for a,b in((-.25,-.25),(.25,.25),(-.25,.25),(.25,-.25)): x,y=back(M,X+a,Y+b,dt); v=db(at_xy(s,x,y)); o=o+np.where(np.isnan(v),0,np.maximum(v,0)); n=n+~np.isnan(v)
    return np.where(n>=2,o/np.maximum(n,1),np.nan)
def csi(a,b,t,m): A=(a>=t)&m; B=(b>=t)&m; return (A&B).sum(),(A|B).sum()
