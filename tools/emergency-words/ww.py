import requests,time,os,sys
s=requests.Session(); s.headers["User-Agent"]="Mozilla/5.0 (compatible; weather-text-research)"
for y in range(2007,2027):
    for ph in ("TO","FF"):
        f=f"ww/{ph}-{y}.csv"
        if os.path.exists(f): continue
        r=s.get("https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py",params=dict(accept="csv",sts=f"{y}-01-01T00:00Z",ets=f"{y+1}-01-01T00:00Z",limitps="yes",phenomena=ph,significance="W",limit1="yes"),timeout=300)
        print(f,r.status_code,len(r.content),r.text[:200].replace("\n","|") if y==2007 or r.status_code!=200 else "",flush=True)
        if r.status_code!=200: sys.exit(1)
        open(f,"wb").write(r.content); time.sleep(5)
