"""Storm tops joined from the radars' own small top files (EET): how to weigh the radars. Adds names to tops_score. python3 tops_mix.py practice"""
import sys; sys.path.insert(0,"."); import tops_score as t,numpy as np
from tops_score import E,Z
old=t.get
def wm(i,L,floor=30,low=2.,p=1.):
    v,d=E[i+"|v"],E[i+"|d"]; w=np.exp(-(d/L)**2)+1e-6; w=np.where(d<floor,w*np.maximum(d/floor,.02)**2,w); w=np.where(d>300,0,w)
    has=v>low; W=(w*has).sum(0); m=(w*has*v).sum(0)/np.maximum(W,1e-9); share=W/np.maximum(w.sum(0),1e-9); return np.where(share>p*.01*50,m,0)
def get(i,n):
    if n.startswith("wm"):
        a=n[2:].split("_"); return wm(i,float(a[0]),*(float(x) for x in a[1:])) if i+"|v" in E else None
    if "+" in n:
        q=[get(i,x) for x in n.split("+")]
        if any(x is None for x in q): return None
        s=np.stack(q); h=s>1.5; return np.where(h.sum(0)>=len(q)/2,(s*h).sum(0)/np.maximum(h.sum(0),1),0)
    return old(i,n)
t.get=get
if __name__=="__main__": t.table(sys.argv[1],sys.argv[2:])
