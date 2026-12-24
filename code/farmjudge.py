"""Wind farms and false storms, by RULES.md. python3 farmjudge.py <maps folder> <variant> <set.json ...>"""
import sys,json,os,gzip; sys.path.insert(0,"code"); import numpy as np,noaa; from scipy import ndimage as nd
from pts import dryclear
LA=54.995-np.arange(3500)/100; LO=-129.995+np.arange(7000)/100; S8=np.ones((3,3)); K2=1.112**2*np.cos(np.radians(LA))
R=[r for r in json.load(open("data/radars.json")) if os.path.exists(f"tab/{r[0][1:]}.bin")]
def always():
    """share of random scans with echo (10 dBZ+), of the radar whose beam is the lowest there, on NOAA's cells"""
    f="data/always.npy"
    if os.path.exists(f): return np.load(f)
    o=np.zeros((3500,7000),np.uint8); best=np.full((3500,7000),1e9,np.float32); KA=4/3*6371.; e=np.radians(.5)
    for r in R:
        b=np.fromfile(f"tab/{r[0][1:]}.bin",np.uint8)[2*180000:3*180000].reshape(720,250); y0,y1=int((54.995-r[2]-2.1)*100),int((54.995-r[2]+2.1)*100); d=2.1/np.cos(np.radians(r[2]+2)); x0,x1=int((r[3]-d+129.995)*100),int((r[3]+d+129.995)*100); y0,x0=max(0,y0),max(0,x0); la=np.radians(LA[y0:y1])[:,None]; lo=np.radians(LO[x0:x1])[None]; p,l=np.radians(r[2]),np.radians(r[3])
        a=np.sin((la-p)/2)**2+np.cos(p)*np.cos(la)*np.sin((lo-l)/2)**2; k=2*6371*np.arcsin(np.sqrt(a)); az=np.degrees(np.arctan2(np.sin(lo-l)*np.cos(la),np.cos(p)*np.sin(la)-np.sin(p)*np.cos(la)*np.cos(lo-l)))%360; h=r[4]/1000+KA*np.cos(e)/np.cos(e+k/KA)-KA; v=b[(az*2).astype(int)%720,np.minimum(249,k.astype(int))]; w=(k<215)&(h<best[y0:y1,x0:x1]); o[y0:y1,x0:x1][w]=v[w]; best[y0:y1,x0:x1][w]=h[w]
    o=nd.maximum_filter(o,3); np.save(f,o); return o
def land():
    """US land, roughly: within 60 km of two airport stations of the archive"""
    f="data/land.npy"
    if os.path.exists(f): return np.load(f)
    S=set()
    for p in os.listdir("truth"): S|={(s["lat"],s["lon"]) for s in json.load(gzip.open("truth/"+p))["stations"]}
    g=np.zeros((350,700),int); la=54.95-np.arange(350)/10; lo=-129.95+np.arange(700)/10
    for a,b in S: g+=(((la[:,None]-a)*111.2)**2+((lo[None]-b)*111.2*np.cos(np.radians(a)))**2<60**2)
    o=np.kron(g>=2,np.ones((10,10),bool)); np.save(f,o); return o
def patches(m,least=1.):
    l,n=nd.label(m,S8)
    if not n: return []
    a=nd.sum(np.broadcast_to(K2[:,None],m.shape),l,range(1,n+1)); c=nd.center_of_mass(m,l,range(1,n+1)); return [(i+1,float(x),LA[int(p[0])],LO[int(p[1])]) for i,(x,p) in enumerate(zip(a,c)) if x>=least],l
CUT=(slice(480,3100),slice(400,6400))
def one(a):
    d,v,f=a; i=f["id"]; g=f"{d}/{i}.{v}.grid"
    if not os.path.exists(g): return None
    A,US,k2=always()[CUT],land()[CUT],K2[CUT[0]][:,None]; o=noaa.lev(np.fromfile(g,np.uint8).reshape(3500,7000)[CUT]); b,h=(noaa.read(f"raw/{i}/{k}.gz")[CUT] for k in("base","hsr")); own=~np.isnan(o); o=np.where(own,o,-99); big=lambda x,n=7:nd.maximum_filter(x,n); wide=lambda x:nd.maximum_filter(x,25); tot={}; strange=[]
    def pat(m):
        l,n=nd.label(m,S8)
        if not n: return [],l
        ix=range(1,n+1); a=nd.sum(np.broadcast_to(k2,m.shape),l,ix); c=nd.center_of_mass(m,l,ix); return [(q+1,float(x),LA[CUT[0]][int(p[0])],LO[CUT[1]][int(p[1])]) for q,(x,p) in enumerate(zip(a,c)) if x>=1],l
    if f["set"]!="severe":
        t=json.load(gzip.open(f"truth/{i}.json.gz")); gy,gx=np.meshgrid(LA[10::20],LO[10::20],indexing="ij"); dc=np.kron(dryclear(t,gy.ravel(),gx.ravel()).reshape(gy.shape),np.ones((20,20),bool))[CUT]&own&US; tot["dry and clear, 1000 km2"]=float((dc*k2).sum()/1000); tot["  of it always-echo places"]=float((((A>=25)&dc)*k2).sum()/1000)
        M=dict(ours=o); M["NOAA base"]=b; M["NOAA lowest"]=h; W={k:wide(x) for k,x in M.items()}
        for n,x in M.items():
            other=np.maximum.reduce([W[k] for k in M if k!=n])
            for c in(5,20,35,45): m=(x>=c)&dc; q,l=pat(m); tot[f"{n}: patches of {c}+"]=len(q); tot[f"{n}: patches of {c}+ no other map has"]=sum(other[l==k].max()<20 for k,*_ in q)
    mx=np.maximum(big(b),big(h)); p,l=pat((o>=45)&(mx<20)&(np.maximum(wide(b),wide(h))<40)&US)
    for k,km2,la,lo in p: m=l==k; strange.append((i,round(float(la),2),round(float(lo),2),round(km2,1),float(o[m].max()),int(A[m].max())))
    c=(b>=45)&(h>=45)&own; full=np.zeros((3500,7000),bool); full[CUT]=o>=40; ok=noaa.within(full,6)[CUT]; far=A>=25; return tot,strange,[int(x.sum()) for x in(c,c&ok,c&far,c&far&ok)]
if __name__=="__main__":
    from concurrent.futures import ProcessPoolExecutor
    d,v=sys.argv[1:3]; always(); land(); F=[f for q in sys.argv[3:] for f in json.load(open(q))["frames"]]; tot={}; strange=[]; core=[0]*4; n=0
    with ProcessPoolExecutor(int(os.environ.get("N","3"))) as ex:
        for r in ex.map(one,[(d,v,f) for f in F]):
            if r is None: continue
            n+=1; [tot.__setitem__(k,tot.get(k,0)+x) for k,x in r[0].items()]; strange+=r[1]; core=[a+b for a,b in zip(core,r[2])]
    print(n,"moments"); [print("%-34s %.0f"%x) for x in tot.items()]; print("ours 45+ where neither NOAA map has anything like it:",len(strange),"| at always-echo places:",sum(s[5]>=25 for s in strange),"| 55+:",sum(s[4]>=55 for s in strange)); [print("  ",s) for s in sorted(strange,key=lambda s:-s[4])[:30]]
    print("storm cores kept: %.4f%% of %d km2; over always-echo places %.4f%% of %d"%(100*core[1]/max(1,core[0]),core[0],100*core[3]/max(1,core[2]),core[2]))
