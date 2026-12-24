"""90 days, 12 radars spread over the country: when did the whole bucket of radar files stand still?"""
import sys,json; sys.argv=["x","none","0"]
import datetime as dt,os
H=os.path.dirname(os.path.abspath(__file__)); src=open(H+"/outage.py").read().split("E=dt.datetime")[0]; exec(src)
E=dt.datetime(1970,1,1); s=lambda d:int((d-E).total_seconds()); end=dt.datetime(2026,12,23)
S="FFC TLX MTX ENX PDT LOT GRK CLE RTX ICT AMX BOX FTG EWX DMX ABX VTX GSP LWX MPX".split()
def one(a): c,d=a; return c,[(s(ktime(k)),s(m)) for k,m,z in lsall(L3,f"{c}_N0B_{d:%Y_%m_%d}_")]
with ThreadPoolExecutor(6) as ex: R=list(ex.map(one,[(c,end-dt.timedelta(days=i)) for i in range(90,-1,-1) for c in S]))
o={c:sorted(sum([r for q,r in R if q==c],[])) for c in S}; json.dump(o,open(H+"/outage_l3_90.json","w")); print(sum(map(len,o.values())))
