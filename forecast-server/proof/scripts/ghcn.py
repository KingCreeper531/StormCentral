import subprocess,csv,io,random,collections,datetime as D,numpy as np
st={}
for l in open("ghcn/st.txt"):
    i=l[:11]; 
    if i[:3] in("USS","USR") and l[38:40] not in("AK","HI"): st[i]=(float(l[12:20]),float(l[21:30]),float(l[31:37]),l[38:40])
print(len(st)); rec=collections.defaultdict(dict)
for y in(2025,2026):
    p=subprocess.Popen(f"curl -s https://noaa-ghcn-pds.s3.amazonaws.com/csv.gz/by_year/{y}.csv.gz | gunzip | grep -E '^US[SR]' | grep -E 'TMAX|TMIN'",shell=True,stdout=subprocess.PIPE,text=True)
    for l in p.stdout:
        c=l.split(",")
        if c[0] in st and not c[5].strip() and (y==2026 or c[1]>="20251201"): rec[c[0]][(c[1],c[2])]=int(c[3])/10
good=[i for i in rec if len(rec[i])>650 and st[i][2]>0]; random.seed(1); s=sorted(i for i in good if i[2]=="S"); r=sorted(i for i in good if i[2]=="R"); print("SNOTEL",len(s),"RAWS",len(r))
pick=sorted(random.sample(s,min(150,len(s)))+random.sample(r,min(200,len(r)))); days=[D.date(2025,12,1)+D.timedelta(n) for n in range(390)]
hi=np.full((len(pick),390),np.nan,"f4"); lo=hi.copy()
for a,i in enumerate(pick):
    for (d,e),v in rec[i].items():
        k=(D.date(int(d[:4]),int(d[4:6]),int(d[6:]))-days[0]).days
        if 0<=k<390: (hi if e=="TMAX" else lo)[a,k]=v
np.savez("ghcn/obs.npz",hi=hi,lo=lo); w=csv.writer(open("ghcn/pick.csv","w"),lineterminator="\n"); w.writerow("row,id,lat,lon,elev_m,state".split(","))
for a,i in enumerate(pick): w.writerow([a,i,*st[i]])
print(np.isfinite(hi).mean(),np.nanmax([st[i][2] for i in pick]))
