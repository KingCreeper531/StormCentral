import sys,json; sys.path.insert(0,"."); from s3 import *; import statistics as st
now=dt.datetime.utcnow(); a=[];b=[]
for s in "KTLX KJKL KFFC KDTX KMPX KFWS KOKX KATX KMUX KPAH KIND KRAX KCLE KDOX".split():
    k=[x for x in ls(L2,f"{now-dt.timedelta(hours=2):%Y/%m/%d}/{s}/",all=True) if not x[0].endswith("_MDM")][-14:]; t=[dt.datetime.strptime(x[0].split("/")[-1][4:19],"%Y%m%d_%H%M%S") for x in k]
    for i in range(len(k)-1): a.append((k[i][1]-t[i+1]).total_seconds()); b.append((t[i+1]-t[i]).total_seconds())
q=lambda v:[round(x) for x in (min(v),st.median(v),sorted(v)[int(.9*len(v))],max(v))]
print("whole volume file after the end of its scan, s (least, middle, 90%, most):",q(a),"length of a scan",q(b),len(a))
c=[]
for s in "TLX JKL FFC DTX MPX FWS OKX ATX".split():
    for p in ("EET","DVL"):
        k=ls(L3,f"{s}_{p}_{now-dt.timedelta(hours=1):%Y_%m_%d_%H}"); c+=[(m-dt.datetime.strptime(x[-19:],"%Y_%m_%d_%H_%M_%S")).total_seconds() for x,m,z in k]
print("EET and DVL file after its own time (start of the scan), s:",q(c),len(c))
