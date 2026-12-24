# Which way of fading: chosen on the even days, shown on the odd ones.
import glob, numpy as np, sys
sys.argv=[sys.argv[0]]
src=open('judge.py').read().split("names = sys.argv")[0]; exec(src)
names=[n for n in sorted(glob.glob('*.json')) if n not in ('october-2025.json','plains-and-lakes-smoke-2025.json')]; C={n:cases(n,1) for n in names}
def ff(kind,a,e): return a*np.exp(-h/e) if kind=="exp" else a*np.clip(1-h/e,0,1)
def mv(c,w): return np.maximum(0,c[2]+w*(c[0]-c[1])[:,None])
R=[]
for kind,ends in (("exp",(6,12,24)),("line",(12,18,24,30,36,48))):
    for a in (.5,.6,.7,.8,.9,1.):
        for e in ends:
            w=ff(kind,a,e); E=[off(mv([x[c[4]%2==0] for x in c],w),c[3][c[4]%2==0]) for c in C.values()]; R.append((np.mean(E),kind,a,e))
R.sort(); print("even days, all 48 h:",[(round(x[0],2),*x[1:]) for x in R[:4]],"best line:",[(round(x[0],2),*x[1:]) for x in R if x[1]=="line"][:4])
rules={"model":("exp",0.,1),"exp .8/24":("exp",.8,24),"exp .8/12":("exp",.8,12),"line":next(x for x in R if x[1]=="line")[1:],"line .8/24":("line",.8,24)}
for n,c in C.items():
    o=c[4]%2==1; d=[x[o] for x in c]; y=d[3]; print("==",n[:-5],len(y),"over 100:",(y>100).sum())
    for r,k in rules.items():
        p=mv(d,ff(*k)); s=f"  {r:11s}{str(k) if r=='line' else '':22s}"
        for lo,hi in ((0,6),(6,12),(12,24),(24,48)):
            P,Y=p[:,lo:hi],y[:,lo:hi]; bad=Y>100; ok=Y<=50; s+=f" | {off(P,Y):5.1f} miss {(P[bad]<=100).mean() if bad.sum()>200 else float('nan'):4.0%} false {(P[ok]>100).mean():5.1%}"
        print(s)
    # by station day: is it better on most days?
    p=mv(d,ff("line",.8,24)); e0=np.nanmean(np.abs(d[2][:,:12]-y[:,:12]),1); e1=np.nanmean(np.abs(p[:,:12]-y[:,:12]),1); print(f"  first 12 h closer in {np.nanmean(e1<e0):.0%} of the starts; days on which it was closer overall: {sum(np.nanmean(e1[d[4]==k])<np.nanmean(e0[d[4]==k]) for k in set(d[4]))} of {len(set(d[4]))}")
