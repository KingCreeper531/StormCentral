"""Where NOAA has 15 dBZ and more, it rains and our first version is empty: did the raw scan have it or did the cleaning take it? python3 miss.py"""
import sys,collections; from stick import *; sys.path.insert(0,R+"/../../t"); from s3 import get,L3; import l3read as X
F=frames("practice"); c=collections.Counter(); ex=[]
for f in F:
    t=truth(f); a=dbzs(values("noaa:base",[f])[f["id"]][0]); b=dbzs(values("v1",[f])[f["id"]][0]); h=dbzs(values("noaa:hsr",[f])[f["id"]][0]); P=json.load(open(f"{R}/maps/v1/{f['id']}.pts.json")); K=json.load(open(f"{R}/keys/{f['id']}.json"))
    m=t["wet"]&(a>=15)&(b<5); c["NOAA 15+ dBZ and it rains, ours empty"]+=int(m.sum()); c["of all with NOAA 15+ and rain"]+=int((t["wet"]&(a>=15)).sum())
    for i in np.flatnonzero(m): c["km %d"%(min(4,t["radar_km"][i]//50)*50)]+=1; c["relief>=500"]+=int(t["relief"][i]>=500); ex.append((f["id"],t["id"][i],t["code"][i],int(t["inten"][i]),float(t["radar_km"][i]),float(a[i]),float(h[i]),P.get(t["id"][i]),t["lat"][i],t["lon"][i],K))
print(dict(c)); hv=[e for e in ex if e[2]=="r" and e[3]>=2]; near=[e for e in ex if e[4]<150]; rng=np.random.default_rng(3); pick=hv+[e for e in (near[i] for i in rng.choice(len(near),40,replace=False)) if not any(e is h for h in hv)]; D={}; why=collections.Counter()
for e in pick:
    s=e[7][2]; k=(e[0],s)
    if k not in D: D[k]={p:X.read(get(L3+"/"+e[10][s][p][0])) for p in("N0B","N0H") if p in e[10][s]} if False else {"N0B":X.read(get(L3+"/"+e[10][s]["N0B"][0]))}
    d=D[k]["N0B"]; g=np.linspace(-1.5,1.5,7); yy,xx=np.meshgrid(g,g); v=X.sample(d,e[8]+yy.ravel()/111.2,e[9]+xx.ravel()/111.2/np.cos(np.radians(e[8]))); raw=float(np.nanmedian(v)); w="raw scan had it (median 10+), the cleaning took it" if raw>=10 else "raw scan weak or empty there"; why[("heavy" if e in hv else "sample",w)]+=1
    if e in hv: print(e[0],e[1],"%.0f km"%e[4],"NOAA %.0f / %.0f"%(e[5],e[6]),"radar",s,"raw middle %.0f"%raw,"scan age",e[7][1])
print(why)
