# the same layout as forecast-proof-data's given/, from my own extraction
import sys,json,gzip,os,numpy as np,ev,prep as P
os.makedirs("given",exist_ok=True)
for n in ev.names(sys.argv[1].split(",")):
    z=dict(np.load(f"p/{n}.npz")); q=np.round(ev.chances(z)); f=lambda a,s:[None if not np.isfinite(v) else round(float(v),2) for v in a[s]]
    s=[dict(lat=float(P.ST[i]["lat"]),lon=float(P.ST[i]["lon"]),mid=z["mid"][i].tolist(),t=f(z["bt"],i),w=f(z["bw"],i),g=f(z["bg"],i),nt=f(z["nt"],i),nw=f(z["nw"],i),ng=f(z["ng"],i),p=f(q,i)) for i in range(P.N)]
    gzip.open(f"given/{n}.json.gz","wt",3).write(json.dumps(dict(now=float(z["now"]),base=float(z["H"][0]),s=s)))
