import sys,json,os; sys.path.insert(0,"code"); import numpy as np,noaa; from concurrent.futures import ProcessPoolExecutor
def one(a):
    d,fn,la,lo=a; o=f"{d}/{fn}.cut.npy"
    if os.path.exists(o): return
    g=np.full((3500,7000),-999.,np.float32); v=noaa.read(d+"/"+fn); j=int((54.995-la)*100); i=int((lo+129.995)*100); s=(slice(max(0,j-90),j+91),slice(max(0,i-120),i+121)); np.save(o,np.array([s[0].start,s[1].start])); np.save(o[:-4]+".v.npy",v[s])
J=[]
for n in range(24):
    d=f"now/{n}"; I=json.load(open(d+"/in.json")); J+=sorted({(d,m["noaa"][k][0],I["lat"],I["lon"]) for m in I["moments"] for k in m["noaa"]})
with ProcessPoolExecutor(2) as ex: list(ex.map(one,J,chunksize=4))
print(len(J),"files cut")
