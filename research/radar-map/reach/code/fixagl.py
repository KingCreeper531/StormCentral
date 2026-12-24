"""The places in clear dry weather had been given ground height 0. Real height from the terrain tiles, and the lightning columns, into the saved table. python3 fixagl.py B"""
import pickle,sys,numpy as np; import block,io,urllib.request,time; from PIL import Image; from concurrent.futures import ThreadPoolExecutor; H=__import__("os").path.dirname(__import__("os").path.abspath(__file__))
CACHE={}
def fetch(k):
    for w in(0,1,3,8,20):
        time.sleep(w)
        try: a=np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{k[0]}/{k[1]}/{k[2]}.png",timeout=30).read())).convert("RGB")).astype(np.float32); return k,a[...,0]*256+a[...,1]+a[...,2]/256-32768
        except Exception as e: err=e
    raise err
def heights(lat,lon,z):
    n=256*2**z; s=np.sin(lat); X=np.floor((lon/(2*np.pi)+.5)*n).astype(int); Y=np.floor((.5-np.log((1+s)/(1-s))/(4*np.pi))*n).astype(int); need={(z,int(a),int(b)) for a,b in zip(X>>8,Y>>8)}-set(CACHE)
    with ThreadPoolExecutor(8) as ex: CACHE.update(ex.map(fetch,need))
    o=np.zeros(lat.shape,np.float32); k=(X>>8)*100000+(Y>>8)
    for q in np.unique(k): m=k==q; o[m]=CACHE[(z,int(q//100000),int(q%100000))][Y[m]&255,X[m]&255]
    return np.maximum(o,0)
p=H+f"/../data/{sys.argv[1]}.pkl"; d=pickle.load(open(p,"rb")); assert not d.get("aglfixed"); c=d["cols"]; o=0; L={k:[] for k in("g_n8","g_n25","g_last")}; chk=[]
for i,n in enumerate(d["n"]):
    ns=d["ns"][i]; la,lo=d["la"][i],d["lo"][i]; g=heights(np.radians(la),np.radians(lo),8)/1000
    for k in("agl","agl2","agl3","t_lower"): d["M"][o+ns:o+n,c.index(k)]-=g[ns:]
    chk.append(g[ns:]); z=np.load(H+f"/../data/glm/{d['ids'][i]}.npz")
    for k in L: L[k].append(z[k[2:]].astype(np.float32))
    o+=n
d["M"]=np.concatenate([d["M"]]+[np.concatenate(L[k])[:,None] for k in L],1); d["cols"]=c+list(L); d["aglfixed"]=True
print("ground height at clear places km 10/50/90%",np.percentile(np.concatenate(chk),[10,50,90])); a=d["M"][:,c.index("agl")]; print("height of the beam above ground, stations / clear places, middle:",np.nanmedian(a[d["st"]]),np.nanmedian(a[~d["st"]]),"under 0:",float(np.mean(a[~d["st"]]<0))); pickle.dump(d,open(p,"wb"),4)
