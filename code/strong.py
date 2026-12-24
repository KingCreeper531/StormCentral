"""Used-up summer moments: patches of 45+ dBZ in ours without 40 in NOAA's maps within 10 km. What does NOAA have there?"""
import sys,json,os,re; sys.path.insert(0,"code"); import numpy as np,noaa,glob,datetime as dt; from scipy import ndimage as nd; import collections
LA=54.995-np.arange(3500)/100; K2=1.112**2*np.cos(np.radians(LA)); rows=[]
for f in json.load(open("data/sum.json"))["frames"]:
    i=f["id"]; T=dt.datetime.strptime(f["time"],"%Y-%m-%dT%H:%M:%SZ"); o=np.nan_to_num(noaa.lev(np.fromfile(f"maps/SUM/{i}.v2.grid",np.uint8).reshape(3500,7000)),nan=-99); N=[noaa.read(f"raw/{i}/base.gz"),noaa.read(f"raw/{i}/hsr.gz")]
    for p in glob.glob("maps/near/*"):
        t=dt.datetime.strptime(re.search(r"_(\d{8}-\d{6})\.",p)[1],"%Y%m%d-%H%M%S")
        if abs((t-T).total_seconds())<=300: N.append(noaa.read(p))
    l,n=nd.label(o>=45,np.ones((3,3))); box=nd.find_objects(l); g=N[0]
    for x in N[1:]: g=np.maximum(g,x)
    for q,b in enumerate(box,1):
        c=l[b]==q; km=float((c*K2[b[0]][:,None]).sum())
        if km<1: continue
        W=lambda r,a=g:a[max(0,b[0].start-r):b[0].stop+r,max(0,b[1].start-r):b[1].stop+r].max()
        if W(10)>=40: continue
        rows.append((i,round(float(LA[b[0].start]),2),round(-129.995+b[1].start/100,2),round(km,1),float(o[b][c].max()),float(W(10)),float(W(3)),float(W(3,N[1]))))
print(len(rows)); h=lambda v,e:np.histogram(v,e)[0]; print("NOAA's strongest within 10 km: under 5, 5-20, 20-30, 30-35, 35-40:",h([r[5] for r in rows],[-1e3,5,20,30,35,40])); print("within 3 km:",h([r[6] for r in rows],[-1e3,5,20,30,35,40])); print("ours 45-50, 50-55, 55+:",h([r[4] for r in rows],[45,50,55,99])); print(collections.Counter(r[0] for r in rows))
for r in sorted(rows,key=lambda r:r[6])[:8]+sorted(rows,key=lambda r:-r[3])[:5]: print(r)
