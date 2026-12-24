"""The four files per radar of one moment on disk, for the cost test. python3 dump.py <frame> <folder>"""
import sys; sys.argv=[sys.argv[0],"../../stick-reach"]+sys.argv[1:]
from extract import *
f=[x for x in json.load(open(ROOT+"/frames.json"))["frames"] if x["id"]==sys.argv[2]][0]; T=K.when(f); D=sys.argv[3]; os.makedirs(D,exist_ok=True); m=dt.timedelta
def one(r):
    c=r[0][1:]; b=newest(c,"N0B",T,lambda x:there(x)<=T and ktime(x[0])>T-m(minutes=12),25)
    if not b: return r[0],None
    kb=ktime(b[0]); o={}
    for p in("N0B","N0H","N0C","EET"):
        x=b if p=="N0B" else newest(c,p,T,(lambda x:ktime(x[0])<=kb and ktime(x[0])>kb-m(minutes=12)) if p!="EET" else (lambda x:there(x)<=T and ktime(x[0])>T-m(minutes=20)),25)
        if x: open(D+"/"+x[0],"wb").write(get(L3+"/"+x[0])); o[p]=x[0]
    return r[0],o
with ThreadPoolExecutor(8) as ex: L=dict(ex.map(one,RADARS))
json.dump({k:v for k,v in L.items() if v},open(D+"/list.json","w")); print(sum(v is not None for v in L.values()),"radars, MB %.1f"%(sum(os.path.getsize(D+"/"+x) for x in os.listdir(D))/1e6))
