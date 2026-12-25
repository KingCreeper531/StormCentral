"""The storms nobody has looked at, counted once by numbers/UNSEEN-COUNT.md. python3 unseen2.py <looks dir> <order tsv> <result json> <how many>"""
import sys,json,os; sys.path.insert(0,"code"); from net import *; import numpy as np,noaa; from concurrent.futures import ThreadPoolExecutor
D,O,J,N=sys.argv[1:5]; N=int(N); K4=lambda q:(q["id"],q["time"],float(q["lat"]),float(q["lon"])); L={K4(q):q for q in json.load(open(D+"/looks.json"))}; R={K4(r):r for r in json.load(open(J))}
order=[(a,b,float(c),float(d)) for a,b,c,d in(l.split("\t")[:4] for l in open(O).read().split("\n")[1:] if l)]; order=list(dict.fromkeys(order))
have=[k for k in order if k in R]; use=[k for k in have if R[k]["before"]["p"]>=40][:N]; print(len(order),"drawn,",len([k for k in order if k in L]),"with files,",len(have),"worked,",len(use),"used")
before=sum(R[k]["before"]["a"] for k in use); farm=sum(R[k]["farm"]["a"] for k in use); after=sum(R[k]["v"]["now"]["a"] for k in use); loss=lambda k:R[k]["before"]["p"]-R[k]["v"]["now"]["p"]
print("45+ area %.0f km2, kept %.2f %% (after farms alone %.2f %%)"%(before,100*after/before,100*farm/before)); W=[k for k in use if loss(k)>3+1e-6]; print("more than 3 dB weaker:",len(W),"; more than 5:",sum(loss(k)>5 for k in use),"; lose over a third of 10 km2 and more:",sum(R[k]["before"]["a"]>=10 and R[k]["v"]["now"]["a"]<R[k]["before"]["a"]*2/3 for k in use))
for k in W: r=R[k]; print("  ",*k[:2],L[k]["them"],"%d km away, %.1f to %.1f (farms %.1f), next beam %.1f"%(r["km"],r["before"]["p"],r["v"]["now"]["p"],r["farm"]["p"],r["at"]["up"]))
def mrms(k):
    t=ktime(L[k]["N0B"])+dt.timedelta(minutes=2); g=[]
    for p in("MergedBaseReflectivityQC_00.50","SeamlessHSR_00.00"):
        q=[]
        for u in sorted({t,t+dt.timedelta(minutes=6)},key=lambda x:x):
            q+=re.findall(r"<Key>([^<]+)",get(f"{MR}/?list-type=2&prefix=CONUS/{p}/{u:%Y%m%d}/MRMS_{p}_{u:%Y%m%d-%H}").decode())
        tm=lambda x:dt.datetime.strptime(x[-24:-9],"%Y%m%d-%H%M%S"); q=[x for x in sorted(set(q)) if dt.timedelta(0)<=tm(x)-t<=dt.timedelta(minutes=6)]
        if not q: return None
        f=f"/dev/shm/tm/{k[0]}_{k[2]}_{k[3]}_{os.path.basename(q[0])}"; os.path.exists(f) or keep(f,get(f"{MR}/{q[0]}")); v=noaa.read(f); os.remove(f); la,lo=L[k]["lat"],L[k]["lon"]; y,x=round((54.995-la)*100),round((lo+129.995)*100); g.append(v[y-32:y+33,x-45:x+46].copy())
    return y,x,g
os.makedirs("/dev/shm/tm",exist_ok=True)
with ThreadPoolExecutor(3) as ex: M=dict(zip(use,ex.map(mrms,use)))
S={n:np.zeros(4) for n in("before","after")}; cores=np.zeros(3); no=0
for k in use:
    if M[k] is None: no+=1; continue
    y,x,(b,h)=M[k]; c=np.fromfile(f"{J}.cells/{k[0]}_{k[1].replace(':','')}_{k[2]:g}_{k[3]:g}","<f4").reshape(-1,5).astype(float); Y,X=np.nonzero(np.ones(b.shape)); la=54.995-(y-32+Y)/100; lo=-129.995+(x-45+X)/100
    dist=lambda A,B,a,o:np.hypot((A[:,None]-a[None])*111.2,(B[:,None]-o[None])*111.2*np.cos(np.radians(L[k]["lat"])))
    def has(m,A,B,km): m=m.ravel(); return (dist(A,B,la[m],lo[m])<=km).any(1) if m.any() else np.zeros(len(A),bool)
    for n,q in(("before",3),("after",4)):
        z=c[c[:,q]>=45]
        if len(z): nb,nh=has(b>=40,z[:,0],z[:,1],10),has(h>=40,z[:,0],z[:,1],10); S[n]+=[z[:,2].sum(),z[~nb,2].sum(),z[~nh,2].sum(),z[~nb&~nh,2].sum()]
    m=((b>=45)&(h>=45)).ravel()&(np.hypot((la-L[k]["lat"])*111.2,(lo-L[k]["lon"])*111.2*np.cos(np.radians(la)))<=12)
    if m.any():
        cores[0]+=m.sum()
        for i,q in((1,3),(2,4)): z=c[c[:,q]>=40]; cores[i]+=((np.hypot((la[m][:,None]-z[None,:,0])*111.2,(lo[m][:,None]-z[None,:,1])*111.2*np.cos(np.radians(L[k]["lat"])))<=6).any(1).sum() if len(z) else 0)
print("NOAA's maps missing for",no); 
for n,s in S.items(): print("too strong, %s the rule: %.0f km2 of 45+; NOAA's base has no 40 within 10 km at %.2f %%, lowest %.2f %%, both %.2f %%"%(n,s[0],*(100*s[1:]/s[0])))
print("cores of 45+ in both of NOAA's maps: %d cells, kept before %.2f %%, after %.2f %%"%(cores[0],100*cores[1]/cores[0],100*cores[2]/cores[0]))
