"""Strongest echo and tops on the second draw (exam2) and on practice with earlier volumes. python3 score2.py comp|top <practice|exam2> <names, first is the reference; a+b mixes>"""
import sys,json,numpy as np; sys.path.insert(0,".")
Z=dict(np.load("../data/comp2.npz")); Z.update({k:v for k,v in np.load("../data/noaalive.npz").items() if not k.endswith("_age")}); T=json.load(open("../data/topcases2.json")); B=json.load(open("../data/tops_box2.json")); kind,which,*names=sys.argv[1:]
if kind=="comp":
    import comp_score as t; t.Z=Z; t.T=T; t.BX=B; t.AT={k.split("|")[0]:v for k,v in Z.items() if k.endswith("|at")}; old=t.get
    def get(i,n):
        if "+" in n: q=[old(i,x) for x in n.split("+")]; return None if any(x is None for x in q) else np.mean(q,0)
        return old(i,n)
else:
    import tops_score as t; W={}
    for k,v in Z.items():
        a,b=k.split("|"); W[a+"|"+{"L32":"noaaL32","L34":"noaaL34","L36":"noaaL36","L3live":"noaaL3live","top182":"noaa2","top184":"noaa4","top188":"noaa8"}.get(b,b)]=v
    for i,b in B.items(): W[i+"|box"]=np.array(b,float)
    t.Z=W; t.T=T; old=t.get
    def get(i,n):
        if "+" in n: q=[old(i,x) for x in n.split("+")]; return None if any(x is None for x in q) else np.where(np.min(q,0)>0,np.mean(q,0),np.max(q,0))
        return old(i,n)

# control: NOAA's live map moved the same way, by <seconds>. noaamv240
import re,glob
MV={}
for f in glob.glob("../tmp/bm3.log")+glob.glob("../tmp/bmx.log"):
    for l in open(f):
        m=re.match(r"(\w+) motion km/h east (-?\d+) north (-?\d+)",l)
        if m and m[1] not in MV: MV[m[1]]=(int(m[2]),int(m[3]))
get1=get
def get(i,n):
    if n.startswith("noaamv"):
        d=float(n[6:])/3600; u,v=MV[i]; k="noaalive" if kind=="comp" else "noaaL3live"; from scipy.ndimage import shift
        a=t.Z[i+"|"+k]; q=t.Z[i+"|"+k]=shift(a,(-v*d/1.112,u*d/(1.112*np.cos(np.radians(B[i][0]-B[i][2]/2)))),order=0,cval=-99); r=old(i,k); t.Z[i+"|"+k]=a; return r
    return get1(i,n)
t.get=get; t.table(which,names)
