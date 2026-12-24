import sys,os,datetime as D,urllib.request as u
from concurrent.futures import ThreadPoolExecutor as T
S=os.path.dirname(os.path.abspath(__file__)); R=open(S+"/radars").read().split(",")
G=[R[i:i+12] for i in range(0,len(R),12)]
def get(a):
    day,k=a; f=f"{S}/raw/{day}-{k}.csv"
    if os.path.exists(f): return
    d=D.date.fromisoformat(day); e=d+D.timedelta(1)
    url=f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/nexrad_storm_attrs.py?fmt=csv&radar={','.join(G[k])}&sts={d}T12:00Z&ets={e}T12:00Z"
    for n in range(3):
        try: b=u.urlopen(url,timeout=90).read(); break
        except Exception as x: b=None; err=x
    if b is None: print(day,k,err); return
    open(f,"wb").write(b)
os.makedirs(S+"/raw",exist_ok=True)
list(T(4).map(get,[(d,k) for d in sys.argv[1:] for k in range(len(G))]))
