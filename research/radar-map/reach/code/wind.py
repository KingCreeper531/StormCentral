"""False echo at places that always echo (wind farms, ridges, towers: 10 dBZ and more in at least half of 24 random scans), while every station within 75 km was dry all hour.
python3 wind.py <map name=path> ... : over all moments whose map is in ../maps/safe"""
import sys,os,json,glob,numpy as np; H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../stick-reach/code"); import stick as K
z=np.load(H+"/../data/habit.npz"); sh,us=z["share"],z["usual"]; S=json.load(open(H+"/../../stick/radars.json")); FR={}
for r in("stick","stick-reach"):
    for f in json.load(open(H+f"/../../{r}/frames.json"))["frames"]:
        if f["set"]!="exam": FR.setdefault(f["id"],(r,f))
PL=[]
for i,(s,_,la,lo,_h) in enumerate(S):
    a,k=np.nonzero(sh[i]>=50); m=(k>=10)&(k<230); a,k=a[m],k[m]; km=k+.5; az=np.radians((a+.5)/2); d=km/6371; p=np.radians(la); la2=np.arcsin(np.sin(p)*np.cos(d)+np.cos(p)*np.sin(d)*np.cos(az)); lo2=np.radians(lo)+np.arctan2(np.sin(az)*np.sin(d)*np.cos(p),np.cos(d)-np.sin(p)*np.sin(la2)); PL.append(np.c_[np.degrees(la2),np.degrees(lo2),us[i][a,k]/2.-33,km*np.pi/360,np.full(len(a),i)])
PL=np.concatenate(PL); tot={}
for p in sorted(glob.glob(H+"/../maps/safe/%s*.npz"%(sys.argv[1] if len(sys.argv)>1 else ""))):
    i=os.path.basename(p)[:-4]
    if i not in FR: continue
    r,f=FR[i]; K.R=os.path.normpath(H+"/../../"+r); K._t.clear(); t=K.truth(f); dry=np.array([set(l)<={".","?"} for l in t["line"]]); n=np.zeros(len(PL),int); bad=np.zeros(len(PL),bool)
    for a,b,d in zip(t["lat"],t["lon"],dry): m=K.km(a,b,PL[:,0],PL[:,1])<=75; n+=m; bad|=m&(not d)
    q=(n>=2)&~bad; w=PL[q,3]; o=f"{i:26s} places {q.sum():6d}, {w.sum():7.0f} km2: "
    for nm,path in(("base","noaa:base"),("hsr","noaa:hsr"),("v1",H+"/../../stick/maps/v1/{frame}.npz"),("ours",H+"/../maps/safe/{frame}.npz"),("raw",H+"/../maps/raw/{frame}.npz"),("no second look",H+"/../maps/skip/{frame}.npz")):
        g=K.load(path,f)
        if g is None: continue
        v=np.nan_to_num(K.dbz(g.at(PL[q,0],PL[q,1])),nan=-99); x=[100*(w*(v>=c)).sum()/w.sum() for c in(5,20)]; o+=f" {nm} {x[0]:.2f}/{x[1]:.2f}%"; tot.setdefault(nm,[]).append((w.sum(),x[0],x[1]))
    print(o,flush=True)
print("all together, share of the area with 5+ / 20+ dBZ:",{k:"%.2f / %.2f (%d moments)"%(np.average([x[1] for x in v],weights=[x[0] for x in v]),np.average([x[2] for x in v],weights=[x[0] for x in v]),len(v)) for k,v in tot.items()})
