import urllib.request,json,time,os,sys,concurrent.futures as cf
S=[(r.split()[0],x.split(':')[0],(x.split(':')+[''])[1]) for r in open('code/stations.txt') for x in r.split()[1:]]
UA={'User-Agent':'StormCentral (github.com/KingCreeper531/StormCentral)'}
def get(u,t=120):
    for k in range(5):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=t).read()
        except Exception as e: err=e; time.sleep(3*(k+1))
    raise err
os.makedirs('data/obs',exist_ok=True)
def one(s):
    r,x,k=s; f=f'data/obs/{x}.csv'
    if not os.path.exists(f):
        b=get(f'https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station={x}&data=tmpf&data=sknt&data=gust&data=p01i&data=wxcodes&data=peak_wind_gust&year1=2024&month1=12&day1=1&year2=2026&month2=12&day2=23&tz=Etc/UTC&format=onlycomma&latlon=no&elev=no&missing=empty&trace=0.0001&direct=no&report_type=3&report_type=4')
        open(f,'wb').write(b); time.sleep(1)
    for y in(2024,2025,2026):
        g=f'data/obs/{x}.cli{y}.json'
        if not os.path.exists(g): open(g,'wb').write(get(f'https://mesonet.agron.iastate.edu/json/cli.py?station=K{x}&year={y}')); time.sleep(.5)
    return x,os.path.getsize(f)
if __name__=='__main__':
    print(len(S))
    with cf.ThreadPoolExecutor(2) as ex:
        for r in ex.map(one,S): print(*r,flush=True)
