"""Storm by storm: a storm (40+ dBZ, 12 km2 and more) is moved ahead with the shared arrows; what did the radar really see there? python3 change.py tune|test|all"""
import sys,json; from fl import *
S=sys.argv[1]; b=np.arange(-179.5,180,1.); X,Y=np.meshgrid(b,b); R=np.hypot(X,Y); N=len(b); LE=[5,10,20,30]; out=[]; new=[]
def patches(m):
    seen=np.zeros(m.shape,bool); P=[]
    for j,i in zip(*np.nonzero(m)):
        if seen[j,i]: continue
        q=[(j,i)]; seen[j,i]=True
        for a,c in q:
            for u in(a-1,a,a+1):
                for w in(c-1,c,c+1):
                    if 0<=u<N and 0<=w<N and m[u,w] and not seen[u,w]: seen[u,w]=True; q.append((u,w))
        if len(q)>=12: P.append(np.array(q))
    return P
def f(s,M=None,dt=0): x,y=back(M,X,Y,dt); return np.nan_to_num(np.maximum(db(at_xy(s,x,y)),0))
for e in events(None if S=="all" else S):
    for site in e.sites:
        q=e.of(site); last=0
        for s in q:
            if s["t"]-last<900 or not s["motion"].get("old") or not s["motion"]["old"]["v5"]: continue
            last=s["t"]; F=motion(s,"field"); T={}
            for L in LE:
                c=[t for t in q if abs(t["t"]-s["t"]-60*L)<=(90 if L<20 else 150)]
                if c: t=min(c,key=lambda t:abs(t["t"]-s["t"]-60*L)); T[L]=(t["t"]-s["t"],f(t))
            if not T: continue
            for L,(dt,Z) in T.items():
                A=f(s,F,dt); stay=f(s)
                for p in patches((A>=40)&(R<150)&(R>10)):
                    y0,x0=p.mean(0); j0,j1=p[:,0].min()-3,p[:,0].max()+4; i0,i1=p[:,1].min()-3,p[:,1].max()+4; best=(-9,0,0)
                    if j0<12 or i0<12 or j1>N-12 or i1>N-12: continue
                    a=np.maximum(A[j0:j1,i0:i1]-20,0); a=a-a.mean(); na=np.sqrt((a*a).sum())
                    # where near the moved storm does what was really there look most like it? (likeness of the two, so a stronger neighbour doesn't win)
                    for dy in range(-12,13):
                        for dx in range(-12,13):
                            if dx*dx+dy*dy>144: continue
                            w=np.maximum(Z[j0+dy:j1+dy,i0+dx:i1+dx]-20,0); w=w-w.mean(); g=float((a*w).sum()/(na*np.sqrt((w*w).sum())+1e-6))-.004*np.hypot(dx,dy)
                            if g>best[0]: best=(g,dx,dy)
                    near=(np.hypot(X-b[int(x0)],Y-b[int(y0)])<=np.sqrt(len(p)/np.pi)+10); a1=int(((Z>=40)&near).sum()); a0=int(((A>=40)&near).sum()); mv=look(F,np.array([b[int(x0)]]),np.array([b[int(y0)]]))[0]; sp=np.hypot(*mv); al=(best[1]*mv[0]+best[2]*mv[1])/max(sp,.1); cr=(-best[1]*mv[1]+best[2]*mv[0])/max(sp,.1)
                    out.append(dict(like=best[0],ev=e.id,site=site,L=L,area0=a0,area1=a1,max0=float(A[p[:,0],p[:,1]].max()),max1=float(Z[near].max()),off=float(np.hypot(best[1],best[2])),along=float(al),cross=float(cr),speed=float(sp),moved=float(sp*dt/1000)))
                for p in patches((Z>=40)&(R<150)&(R>10)):
                    y0,x0=p.mean(0); near=(np.hypot(X-b[int(x0)],Y-b[int(y0)])<=np.sqrt(len(p)/np.pi)+10); new.append(dict(ev=e.id,L=L,n=len(p),was=int((A[near]>=30).sum())))
    print(e.id,len(out),flush=True)
json.dump(dict(storms=out,new=new),open(H+f"/change_{S}.json","w"))
print("lead | storms, hours | died | shrank to under 2/3 | about the same | grew by half and more | there but not recognized (under 0.6 alike) | km off of the others, middle/90% | turned: sideways over 5 km % | km off without moving, middle | storms of then that weren't there before %")
for L in LE:
    a=[o for o in out if o["L"]==L]; n=[o for o in new if o["L"]==L]
    if not a: continue
    r=np.array([o["area1"]/max(1,o["area0"]) for o in a]); d=r<.1; sh=(r>=.1)&(r<2/3); g=r>1.5; k=~d&(np.array([o['like'] for o in a])>.6); off=np.array([o["off"] for o in a]); cr=np.abs([o["cross"] for o in a])
    print(L,"|",len(a),len({o["ev"] for o in a}),"| %.0f | %.0f | %.0f | %.0f | %.0f | %.1f / %.1f | %.0f | %.1f | %.0f"%(100*d.mean(),100*sh.mean(),100*(~d&~sh&~g).mean(),100*g.mean(),100*(~d&~k).mean(),np.median(off[k]),np.percentile(off[k],90),100*(cr[k]>5).mean(),np.median([o["moved"] for o in a]),100*np.mean([o["was"]<6 for o in n])))
