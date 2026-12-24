import sys,json,math; sys.path.insert(0,"."); from s3 import *
from concurrent.futures import ThreadPoolExecutor
RS=json.load(open("../../stick/radars.json")); C=[c for c in json.load(open("../data/cases.json")) if c["kind"]=="tornado"]
def near(la,lo,box):
    n,w,h,wd=box; a=min(n,max(n-h,la)); o=min(w+wd,max(w,lo)); return math.hypot((a-la)*111.2,(o-lo)*111.2*math.cos(math.radians(la)))
def one(a):
    c,s=a; T=dt.datetime.strptime(c["hour"],"%Y-%m-%dT%H:00Z"); o={}
    for p in ("N0G","N0B","NAG"): o[p]=[k for h in(T-dt.timedelta(hours=1),T) for k,m,z in ls(L3,f"{s[1:]}_{p}_{h:%Y_%m_%d_%H}") if -300<=(dt.datetime.strptime(k[-19:],"%Y_%m_%d_%H_%M_%S")-T).total_seconds()<=3500]
    return c["id"],s,o
J=[(c,r[0]) for c in C for r in RS if near(r[2],r[3],c["box"])<180]; out={}
with ThreadPoolExecutor(6) as ex:
    for i,s,o in ex.map(one,J): out.setdefault(i,{})[s]=o
json.dump(out,open("../data/list_rot.json","w")); print({i:(len(v),sum(len(o["N0G"]) for o in v.values()),sum(len(o["NAG"]) for o in v.values())) for i,v in out.items()})
