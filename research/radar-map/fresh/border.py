"""How rough is a map at the borders between two radars, compared with the ground beside them? python3 border.py <map> [<map> ...]   a map: noaa:base, noaa:hsr or maps/x/{frame}.npz"""
import sys,os,json,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../stick/code"); from stick import *; H=os.path.dirname(os.path.abspath(__file__))
RE=6371.0088; KA=4/3*RE; G=.02; LA=np.arange(50,24,-G); LO=np.arange(-125,-66,G)
def owner(f):
    b=open(f"{H}/nat/{f['id']}.bin","rb"); n=int.from_bytes(b.read(4),"little"); Rs=json.loads(b.read(n)); best=np.full((LA.size,LO.size),np.inf,np.float32); own=np.full(best.shape,-1,np.int16)
    for i,r in enumerate(Rs):
        dl=230/111/np.cos(np.radians(r["lat"]+2)); j=np.flatnonzero(abs(LA-r["lat"])<2.1); k=np.flatnonzero(abs(LO-r["lon"])<dl); 
        if not j.size or not k.size: continue
        s=(slice(j[0],j[-1]+1),slice(k[0],k[-1]+1)); d=km(LA[s[0]][:,None],LO[s[1]][None],r["lat"],r["lon"]); e=np.radians(r["el"]); h=np.where(d<200,r["h"]+KA*np.cos(e)/np.cos(e+d/KA)-KA,np.inf); w=h<best[s]; best[s]=np.where(w,h,best[s]); own[s]=np.where(w,i,own[s])
    return own
M=sys.argv[1:]; T={m:[] for m in M}
W=3                                     # places 3 cells apart: about 5 km, the border between them
for f in frames("practice"):
    if any(not m.startswith("noaa") and not os.path.exists(H+"/"+m.replace("{frame}",f["id"])) for m in M): continue
    V={}
    for m in M:
        g=load(m if m.startswith("noaa") else H+"/"+m,f)
        if g is None: break
        a,o=np.meshgrid(LA,LO,indexing="ij"); v=np.zeros(a.shape,np.float32); n=np.zeros(a.shape,np.uint8)
        for y,x in((-.005,-.005),(.005,.005),(-.005,.005),(.005,-.005)): z=dbz(g.at(a+y,o+x)); k=~np.isnan(z); v+=np.where(k,np.maximum(z,0),0); n+=k
        V[m]=np.where(n==4,v/4,np.nan)
    if len(V)<len(M): continue
    own=owner(f)
    for ax in(0,1):
        sh=lambda A,n:np.roll(A,-n,ax); a,b=own,sh(own,W); at=(a!=b)&(a>=0)&(b>=0); 
        # beside: the same pair moved 6 to 9 cells (10 to 15 km) sideways, both on one radar
        side=[(n,(sh(a,n)==sh(b,n))&at) for n in(-9,-6,6,9)]
        for m in M:
            D=abs(V[m]-sh(V[m],W)); mx=np.maximum(V[m],sh(V[m],W)); ok=(mx>=20)&~np.isnan(D); tot=[0,0,0,0]; k=at&ok; tot[0]=float(D[k].sum()); tot[1]=int(k.sum())
            for n,s in side: k=s&sh(ok,n); tot[2]+=float(sh(D,n)[k].sum()); tot[3]+=int(k.sum())
            T[m].append(tot+[f["case"]])
print("map | dB apart over 5 km across a border | beside it, on one radar | extra at the border (95% range over storms)")
for m in M:
    A=np.array([t[:4] for t in T[m]]); C=np.array([t[4] for t in T[m]]); U=sorted(set(C)); f=lambda A:(A[:,0].sum()/A[:,1].sum(),A[:,2].sum()/A[:,3].sum()); r=np.random.default_rng(1); q=[]
    for _ in range(1000): x=f(np.concatenate([A[C==U[i]] for i in r.integers(0,len(U),len(U))])); q.append(100*(x[0]/x[1]-1))
    x=f(A); print("%-24s %.2f | %.2f | %+.0f%% (%+.0f to %+.0f) | %d places"%(m,*x,100*(x[0]/x[1]-1),*np.percentile(q,[2.5,97.5]),A[:,1].sum()))
