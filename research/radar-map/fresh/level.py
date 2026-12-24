"""Steady differences between neighbouring radars. From places both see from the same height, at one time. python3 level.py"""
import json,glob,os,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); F={os.path.basename(f)[:-5]:json.load(open(f)) for f in sorted(glob.glob(H+"/pairs/*.json"))}
def solve(names,lam=300.,way="mv"):
    """one number a radar (dB to add) so that all neighbours agree best; pulled to 0 where little is known"""
    S=sorted({x for n in names for k in F[n] for x in k.split("-")}); ix={s:i for i,s in enumerate(S)}; A=np.eye(len(S))*lam; b=np.zeros(len(S))
    for n in names:
        for k,v in F[n].items():
            p,q=(ix[x] for x in k.split("-")); w=min(v["n"],1500); d=np.clip(v[way][0],-8,8); A[p,p]+=w; A[q,q]+=w; A[p,q]-=w; A[q,p]-=w; b[p]+=w*d; b[q]-=w*d     # want off[p]-off[q] = q-p seen
    return dict(zip(S,np.linalg.solve(A,b)))
def steps(n,off=None,way="mv"):
    r=[]
    for k,v in F[n].items(): p,q=k.split("-"); d=v[way][0]-((off.get(p,0)-off.get(q,0)) if off else 0); r.append((abs(d),min(v["n"],1500)))
    r=np.array(r); return np.average(r[:,0],weights=r[:,1]) if len(r) else np.nan
if __name__=="__main__":
    names=list(F); w=lambda way,i:np.average([v[way][i] for n in F for v in F[n].values()],weights=[v["n"] for n in F for v in F[n].values()])
    print(len(names),"moments,",sum(len(x) for x in F.values()),"pairs of neighbours at the same height"); print("place by place, dB apart: as scanned %.2f, at one time %.2f; over 10 dB %.1f%% -> %.1f%%"%(w("as",2),w("mv",2),100*w("as",3),100*w("mv",3))); o=np.sum([v["one"] for n in F for v in F[n].values()],0); print("20+ dBZ on one and under 10 on the other: %d -> %d places"%tuple(o))
    s=np.array([(steps(n,None,"as"),steps(n)) for n in names]); print("the steady step between two neighbours (middle difference): %.2f dB as scanned, %.2f at one time"%tuple(np.nanmean(s,0)))
    # closing the circle: a-b, b-c, c-a must add up to 0 if it is the radar itself
    c=[];one=[]
    for n in F:
        P={tuple(k.split("-")):v["mv"][0] for k,v in F[n].items() if v["n"]>=150}; g=lambda a,b:P[(a,b)] if (a,b) in P else -P[(b,a)] if (b,a) in P else None
        S=sorted({x for k in P for x in k})
        for i,a in enumerate(S):
            for j in range(i+1,len(S)):
                if g(a,S[j]) is None: continue
                for z in S[j+1:]:
                    if g(S[j],z) is not None and g(z,a) is not None: c.append(abs(g(a,S[j])+g(S[j],z)+g(z,a))); one+=[abs(g(a,S[j])),abs(g(S[j],z)),abs(g(z,a))]
    if c: print("circles of three:",len(c),"what is left over, middle %.2f dB; one step alone %.2f; if the steps were pure chance: %.2f"%(np.median(c),np.median(one),np.median(one)*3**.5))
    same=solve
    T=[("same moment (can't lose, only the limit)",[(n,[n]) for n in names]),("Jan 25: from 06 UTC, used at 14 and 21",[("bigwinter-260125-14",["bigwinter-260125-06"]),("bigwinter-260125-21",["bigwinter-260125-06"])]),("Jan 25: from 06 and 14, used at 21",[("bigwinter-260125-21",["bigwinter-260125-06","bigwinter-260125-14"])]),
       ("one moment of a storm for the others of the same storm",[(n,[m for m in names if m!=n and m.split("-")[0]==n.split("-")[0] and m.split("-")[1]==n.split("-")[1]]) for n in names]),("Dec 2 to 13, 2026 for Dec 23",[("today-261223-18",[m for m in names if m.split("-")[1][:4]=="2612" and not m.startswith("today")])]),("all other storms, months apart",[(n,[m for m in names if m.split("-")[0]!=n.split("-")[0]]) for n in names])]
    for t,L in T:
        L=[(n,m) for n,m in L if n in F and m and all(x in F for x in m) and F[n]]
        for lam in (300,2000):
            r=[(steps(n),steps(n,solve(m,lam))) for n,m in L]
            if r: r=np.array(r); print(f"{t} (pull {lam}): {len(r)} moments, step {np.nanmean(r[:,0]):.2f} -> {np.nanmean(r[:,1]):.2f} dB, smaller in {(r[:,1]<r[:,0]).sum()}")
    b=solve(names); v=np.array(list(b.values())); print("offsets from all moments: middle size %.1f dB, 90%% %.1f"%(np.median(abs(v)),np.percentile(abs(v),90)),sorted(((round(float(x),1),s) for s,x in b.items()),key=lambda z:-abs(z[0]))[:14])
