"""official lows (GHCN-Daily, USW) for airports in states the IEM download didn't reach; matched by place"""
import subprocess,json,datetime as D,numpy as np,urllib.request,glob,os,sys
sys.path.insert(0,'code')
from vfc import ids,D as ST
T=urllib.request.urlopen('https://noaa-ghcn-pds.s3.amazonaws.com/ghcnd-stations.txt',timeout=120).read().decode();W={}
for l in T.splitlines():
    if l[:3]=='USW':W[l[:11]]=(float(l[12:20]),float(l[21:30]),float(l[31:37]))
k=sorted(W);A=np.array([W[i] for i in k]);M={}
for s in ids:
    a=ST[s];d=np.hypot((A[:,0]-a['lat'])*111,(A[:,1]-a['lon'])*111*np.cos(np.radians(a['lat'])));j=int(np.argmin(d))
    if d[j]<2.5 and abs(A[j,2]-a['elev'])<25:M.setdefault(k[j],s)
D0=D.date(2024,12,1);N=752
def yr(y):
    p=subprocess.Popen(f"curl -s --retry 5 https://noaa-ghcn-pds.s3.amazonaws.com/csv.gz/by_year/{y}.csv.gz | gunzip | grep -E '^USW' | grep TMIN",shell=True,stdout=subprocess.PIPE,text=True);o=[]
    for l in p.stdout:
        c=l.split(',')
        if c[0] in M and not c[5].strip():
            n=(D.date(int(c[1][:4]),int(c[1][4:6]),int(c[1][6:]))-D0).days
            if 0<=n<N:o.append((M[c[0]],n,int(c[3])/10*1.8+32))
    return o
import concurrent.futures as cf
V=np.full((len(ids),N),np.nan,'f4');IX={s:i for i,s in enumerate(ids)}
with cf.ProcessPoolExecutor(3) as ex:
    for o in ex.map(yr,(2024,2025,2026)):
        for s,n,v in o:V[IX[s],n]=v
np.savez_compressed('data/valley/usw.npz',v=V);print(len(M),(np.isfinite(V).sum(1)>400).sum())
