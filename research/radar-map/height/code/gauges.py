"""Daily rain gauges of volunteers (CoCoRaHS) and NWS observers (COOP) with the hour they were read, for days drawn by season. -> ../data/g/<day>.json, stations.json"""
import sys,json,random,os; sys.path.insert(0,"."); from s3 import *
from concurrent.futures import ThreadPoolExecutor
I="https://mesonet.agron.iastate.edu"; os.makedirs("../data/g",exist_ok=True)
ST="AL AZ AR CA CO CT DE FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split()
random.seed(20261223); days=[]
for q in range(4):                      # three days from each season, half of them for the exam
    c=[dt.date(y,m,d) for y in(2025,2026) for m in range(3*q+1,3*q+4) for d in range(2,29) if dt.date(y,m,d)<dt.date(2026,12,20)]; random.shuffle(c); g=[]
    for x in c:
        if len(g)<4 and all(abs((x-dt.date.fromisoformat(u)).days)>3 for u,_ in days+g): g.append((str(x),"practice" if len(g)%2==0 else "exam"))
    days+=g
json.dump(days,open("../data/g/days.json","w")); print(days)
def net(n):
    p=f"../data/g/net_{n}.json"
    if not os.path.exists(p):
        d=json.loads(get(I+f"/geojson/network/{n}.geojson"))["features"]; json.dump({x["id"]:[round(x["geometry"]["coordinates"][1],4),round(x["geometry"]["coordinates"][0],4)] for x in d},open(p,"w"))
def day(a):
    d,n=a
    for k in range(3):
        try: x=json.loads(get(I+f"/api/1/daily.json?date={d}&network={n}",60))["data"]; break
        except Exception as e:
            if k==2: print(d,n,str(e)[:80]); return []
            time.sleep(4)
    return [[n[:2],n[3:],r["station"],r["precip"],None if r["temp_hour"] in(None,"") else int(float(r["temp_hour"]))] for r in x if r["precip"] is not None]
if __name__=="__main__":
    N=[s+"_"+t for s in ST for t in("COCORAHS","COOP")]
    with ThreadPoolExecutor(2) as ex:
        list(ex.map(net,N)); print("stations done",flush=True)
        for d,_ in days:
            p=f"../data/g/{d}.json"
            if os.path.exists(p): continue
            r=[y for x in ex.map(day,[(d,n) for n in N]) for y in x]; json.dump(r,open(p,"w")); print(d,len(r),"wet",sum(x[3]>0.01 for x in r),flush=True)
