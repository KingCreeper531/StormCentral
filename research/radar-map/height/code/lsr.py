import sys,csv,io,json,collections,urllib.request; sys.path.insert(0,"."); from s3 import *
def lsr(a,b):
    u=f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/lsr.py?sts={a:%Y-%m-%dT%H:%MZ}&ets={b:%Y-%m-%dT%H:%MZ}&fmt=csv"
    t=get(u,100).decode("utf8","replace"); r=[]
    for x in csv.DictReader(io.StringIO(t)):
        if x["TYPETEXT"] in("HAIL","TORNADO"):
            try: r.append((x["VALID"],float(x["LAT"]),float(x["LON"]),x["TYPETEXT"],float(x["MAG"]) if x["MAG"] not in("None","") else None,x["SOURCE"],x["STATE"],x["REMARK"][:80] if x["REMARK"] else ""))
            except ValueError: pass
    return r
if __name__=="__main__":
    out=[]
    for y,m0,m1 in ((2025,3,7),(2025,7,10),(2026,3,7),(2026,7,11)):
        for m in range(m0,m1):
            a=dt.datetime(y,m,1); r=lsr(a,dt.datetime(y,m+1,1)); out+=r; print(y,m,len(r),flush=True)
    json.dump(out,open("../data/lsr.json","w"))
