"""From the beam to the eye, live, over the recorded time. For radars with rain: which scan is in each of NOAA's maps, when could that map be had (bucket, picture server), and when was our piece there?
python3 eye.py <start HH:MM> <end HH:MM> (UTC, today)  -> eye.json"""
import sys,os,json,re,shutil,datetime as dt,numpy as np,email.utils,urllib.request
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../t"); sys.path.insert(0,H+"/../stick/code"); from s3 import *; import l3read as X; from mrms import read; from concurrent.futures import ThreadPoolExecutor
E=dt.datetime(1970,1,1); sec=lambda d:(d-E).total_seconds(); day=dt.datetime(2026,12,23); hm=lambda s:day+dt.timedelta(hours=int(s[:2]),minutes=int(s[3:])); A,B=hm(sys.argv[1]),hm(sys.argv[2]); P="MergedBaseReflectivityQC_00.50"; os.makedirs(H+"/tmp/eye",exist_ok=True)
def km(la,lo,A,B): return 12742*np.arcsin(np.sqrt(np.sin(np.radians(A-la)/2)**2+np.cos(np.radians(la))*np.cos(np.radians(A))*np.sin(np.radians(B-lo)/2)**2))
Q=json.load(open(H+"/../stick/radars.json")); files={}
for p in (P,"SeamlessHSR_00.00"):
    c=[]
    for h in sorted({(A-dt.timedelta(minutes=8)+dt.timedelta(minutes=30*i)).strftime("%Y%m%d-%H") for i in range(20) if A-dt.timedelta(minutes=8)+dt.timedelta(minutes=30*i)<=B+dt.timedelta(minutes=29)}): c+=ls(MR,f"CONUS/{p}/{day:%Y%m%d}/MRMS_{p}_{h}")
    files[p]=[(sec(dt.datetime.strptime(re.search(r"_(\d{8}-\d{6})\.",k).group(1),"%Y%m%d-%H%M%S")),sec(m),k) for k,m,s in c]; files[p]=sorted(x for x in files[p] if sec(A)-480<=x[0]<=sec(B))
def grab(k):
    f=H+"/tmp/eye/"+k.split("/")[-1]
    if not os.path.exists(f): open(f,"wb").write(get(MR+"/"+k))
    return read(f)
# the radars with the most rain within 80 km at the middle of the time
v,o=grab(files[P][len(files[P])//2][2]); rows=[]; y=np.arange(-80,81,2.)
yy,xx=np.meshgrid(y,y,indexing="ij"); dd=np.hypot(yy,xx)
def box(q): a=q[2]+yy/111.2; return a,q[3]+xx/111.2/np.cos(np.radians(a))
def samp(v,o,a,b): j=np.round((o["lat1"]-a)/o["dj"]).astype(int); i=np.round((b-o["lon1"])/o["di"]).astype(int); return v[np.clip(j,0,v.shape[0]-1),np.clip(i,0,v.shape[1]-1)]
for q in Q: a,b=box(q); z=samp(v,o,a,b); rows.append((((z>=20)&(dd<80)).sum()/(dd<80).sum(),q))
rows=[q for s,q in sorted(rows,key=lambda x:-x[0])[:22] if s>.08]; print("radars",[q[0] for q in rows],flush=True)
S={}
def scans(q):
    r=[]
    for h in sorted({(A-dt.timedelta(minutes=25)+dt.timedelta(minutes=30*i)).strftime("%Y_%m_%d_%H") for i in range(20) if A-dt.timedelta(minutes=25)+dt.timedelta(minutes=30*i)<=B+dt.timedelta(minutes=29)}): r+=ls(L3,f"{q[0][1:]}_N0B_{h}")
    a,b=box(q); near=np.min([km(a,b,z[2],z[3]) for z in Q if z[0]!=q[0]],axis=0); k=(dd>12)&(dd<80)&(dd<near); out=[]
    for x in r:
        t=ktime(x[0])
        if not (A-dt.timedelta(minutes=20)<=t<=B): continue
        try: d=X.read(get(L3+"/"+x[0])); out.append((sec(t),sec(x[1]),np.nan_to_num(np.maximum(X.sample(d,a[k],b[k]),0))))
        except Exception as e: pass
    return q[0],(a[k],b[k],sorted(out,key=lambda x:x[0]))
with ThreadPoolExecutor(4) as ex: S=dict(ex.map(scans,rows))
print({s:len(v[2]) for s,v in S.items()},flush=True); M={p:{} for p in files}
for p in files:
    for f,m,k in files[p]:
        try: v,o=grab(k)
        except Exception as e: print("broken",k); continue
        finally:
            try: os.remove(H+"/tmp/eye/"+k.split("/")[-1])
            except OSError: pass
        for s,(a,b,L) in S.items():
            z=np.maximum(samp(v,o,a,b),0); w=z>=10
            if w.sum()<150: continue
            c=[(np.corrcoef(z[w],x[2][w])[0,1],x[0]) for x in L if f-1500<=x[0]<=f+60]
            if len(c)<3: continue
            c.sort(reverse=True); M[p].setdefault(s,[]).append([f,m,c[0][1],float(c[0][0]),float(c[0][0]-c[1][0])])
    print(p,len(files[p]),"maps read",flush=True)
json.dump(dict(maps=M,scans={s:[[x[0],x[1]] for x in v[2]] for s,v in S.items()},files=files,window=[sec(A),sec(B)]),open(H+"/eye.json","w")); shutil.rmtree(H+"/tmp/eye",ignore_errors=True)
