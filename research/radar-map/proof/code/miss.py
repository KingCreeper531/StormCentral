"""Storms that both of NOAA's maps show and ours hides (and the other way round), and echo at places that always echo. height/venv/bin/python miss.py"""
import json,gzip,os,sys,numpy as np; sys.path.insert(0,"../../../t"); from mrms import read; from collections import defaultdict
B=os.path.abspath("../.."); F=json.load(open(B+"/stick-proof/frames.json"))["frames"]; E=[("hsr","NOAA lowest beam"),("base","NOAA base")]; tot=defaultdict(float); rows=[]
BL=np.array([(-135,49),(-123.3,49),(-95.2,49),(-94.6,48.7),(-91,48.2),(-89.5,48),(-88.4,48.3),(-84.9,46.9),(-84.5,46.5),(-83.6,46.1),(-83.5,45.8),(-82.5,45.3),(-82.1,43.6),(-82.5,42.6),(-83.1,42.2),(-82.7,41.7),(-81.2,42.2),(-79.8,42.6),(-78.95,42.9),(-79.05,43.3),(-79.2,43.45),(-78.7,43.63),(-76.8,43.63),(-76.2,44.2),(-74.7,45),(-71.5,45.0),(-70.8,45.4),(-70.3,45.9),(-70,46.7),(-69.2,47.45),(-68.3,47.35),(-67.8,47.07),(-67.8,45.7),(-67.0,44.8),(-60,44.8)]); BL=BL[np.argsort(BL[:,0],kind="stable")]; RD=json.load(open("../../stick/radars.json"))
def spread(m,n):      # true within n cells
    o=m.copy()
    for ax in(0,1):
        c=o.copy()
        for k in range(1,n+1): a=np.roll(o,k,ax); b=np.roll(o,-k,ax); c|=a|b
        o=c
    return o
for f in F:
    p={k:f"{B}/proof/maps/{k}/{f['id']}.npz" for k in("A+est","B+est","C")}
    if not os.path.exists(p["B+est"]) or not os.path.exists(f"{B}/stick-proof/maps/noaa/{f['id']}.base.grib2.gz"): continue
    N={}
    for k,_ in E: v,o=read(f"{B}/stick-proof/maps/noaa/{f['id']}.{k}.grib2.gz"); N[k]=v
    ny,nx=N["hsr"].shape; la=o["lat1"]-np.arange(ny)*o["dj"]; lo=o["lon1"]+np.arange(nx)*o["di"]; r=dict(id=f["id"]); ld=la[::10]; od=lo[::10]; dist=np.min([np.hypot((ld[:,None]-q[2])*111.2,(od[None]-q[3])*111.2*np.cos(np.radians(ld))[:,None]) for q in RD],0).repeat(10,0).repeat(10,1)[:ny,:nx]; US=la[:,None]<np.interp(lo,BL[:,0],BL[:,1])[None]; Z1=US&(dist<=230); Z2=~US&(dist<=460)
    for k in p:
        z=np.load(p[k]); v=z["v"]; j=np.rint((float(z["lat0"])-la)/float(z["dlat"])).astype(int); i=np.rint((lo-float(z["lon0"]))/float(z["dlon"])).astype(int); jo=(j>=0)&(j<v.shape[0]-1); io=(i>=0)&(i<v.shape[1]-1); G=np.full((ny,nx),255,np.uint8); w=v[np.ix_(j[jo],i[io])]; w2=v[np.ix_(j[jo]+1,i[io]+1)]; w=np.where((w==255)|(w2==255),255,np.maximum(w,w2)); G[np.ix_(jo,io)]=w; db=np.where((G<2)|(G==255),-99,-32+(G.astype(np.float32)-2)/2); see=G!=255
        z2=(N["hsr"]>=35)&(N["base"]>=35)&Z2; r[f"{k} canada35"]=int(z2.sum()); r[f"{k} canadahid"]=int((z2&~spread(db>=20,3)).sum())
        for t in(35,45,50):
            s=(N["hsr"]>=t)&(N["base"]>=t)&Z1; hid=s&~spread(db>=20,3); r[f"{k} strong{t}"]=int(s.sum()); r[f"{k} hidden{t}"]=int(hid.sum())
            m=(db>=t)&(N["hsr"]>-990)&Z1; r[f"{k} ourstrong{t}"]=int(m.sum()); r[f"{k} onlyours{t}"]=int((m&~spread((N["hsr"]>=20)|(N["base"]>=20),3)).sum())
        if k!="C":
            q=Z1&(N["hsr"]>-990); near=spread((N["hsr"]>=5)|(N["base"]>=5),15); far=q&~near; r[k+" alone5"]=int((far&(db>=5)).sum()); r[k+" far"]=int(far.sum()); r[k+" alone20"]=int((far&(db>=20)).sum())
    rows.append(r); print(r["id"],{k:v for k,v in r.items() if "B+est" in k},flush=True)
json.dump(rows,open("../data/miss.json","w")); S=lambda k:sum(r[k] for r in rows)
for k in("A+est","B+est","C"):
    for t in(35,45,50): print(k,f"NOAA (both maps) {t} dBZ and more: {S(f'{k} strong{t}')} km2-cells, ours shows under 20 dBZ within 3 km at {100*S(f'{k} hidden{t}')/max(1,S(f'{k} strong{t}')):.2f}% | ours {t}+ where NOAA shows under 20: {100*S(f'{k} onlyours{t}')/max(1,S(f'{k} ourstrong{t}')):.2f}% of {S(f'{k} ourstrong{t}')}")

for k in("A+est","B+est","C"): print(k,"Canada side, NOAA 35+:",S(k+" canada35"),"ours under 20: %.1f%%"%(100*S(k+" canadahid")/max(1,S(k+" canada35"))))
for k in("A+est","B+est"): print(k,"echo of ours over 15 km from any of NOAA's: 5+ %d, 20+ %d of %d cells (%.4f%%)"%(S(k+" alone5"),S(k+" alone20"),S(k+" far"),100*S(k+" alone5")/S(k+" far")))
