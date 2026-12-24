import subprocess,json,collections,datetime as D,numpy as np,urllib.request
T=urllib.request.urlopen('https://noaa-ghcn-pds.s3.amazonaws.com/ghcnd-stations.txt',timeout=120).read().decode();st={}
for l in T.splitlines():
    i=l[:11]
    if i[:3] in('USS','USR') and l[38:40] not in('AK','HI') and float(l[31:37])>0:st[i]=(float(l[12:20]),float(l[21:30]),float(l[31:37]),l[38:40])
D0=D.date(2024,12,1);N=752;rec={}
def yr(y):
    p=subprocess.Popen(f"curl -s --retry 5 https://noaa-ghcn-pds.s3.amazonaws.com/csv.gz/by_year/{y}.csv.gz | gunzip | grep -E '^US[SR]' | grep -E 'TMAX|TMIN'",shell=True,stdout=subprocess.PIPE,text=True);o=[]
    for l in p.stdout:
        c=l.split(',')
        if c[0] in st and not c[5].strip():
            k=(D.date(int(c[1][:4]),int(c[1][4:6]),int(c[1][6:]))-D0).days
            if 0<=k<N:o.append((c[0],k,c[2]=='TMIN',int(c[3])/10*1.8+32))
    return o
import concurrent.futures as cf
with cf.ProcessPoolExecutor(3) as ex:
    for o in ex.map(yr,(2024,2025,2026)):
        for i,k,m,v in o:rec.setdefault(i,np.full((2,N),np.nan,'f4'))[int(m),k]=v
g=sorted(i for i in rec if np.isfinite(rec[i][1]).sum()>450);np.savez_compressed('data/valley/ghcn/obs.npz',v=np.array([rec[i] for i in g]));json.dump({i:dict(lat=st[i][0],lon=st[i][1],elev=st[i][2],state=st[i][3]) for i in g},open('data/valley/extra.json','w'));print(len(st),len(g),sum(i[2]=='S' for i in g))
