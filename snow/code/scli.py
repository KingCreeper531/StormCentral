import sys;sys.path.insert(0,'code')
import gzip,os,time,datetime as dt,json,urllib.request
UA={'User-Agent':'StormCentral (github.com/KingCreeper531/StormCentral)','Accept-Encoding':'gzip'}
def days():
    for a,b in((dt.date(2024,11,16),dt.date(2025,4,17)),(dt.date(2025,11,16),dt.date(2026,4,17)),(dt.date(2026,11,16),dt.date(2026,12,23))):
        while a<=b:yield a;a+=dt.timedelta(1)
if __name__=='__main__':
    for d in days():
        f=f'data/snow/cli/{d}.json'
        if os.path.exists(f):continue
        for k in range(5):
            try:
                r=urllib.request.urlopen(urllib.request.Request(f'https://mesonet.agron.iastate.edu/geojson/cli.py?dt={d}',headers=UA),timeout=60);b=r.read();b=gzip.decompress(b) if b[:2]==b'\x1f\x8b' else b;break
            except Exception as e:time.sleep(3*(k+1));b=None
        if b:
            o=[[p['station'],p['lat'],p['lon'],p.get('snow'),p.get('precip'),p.get('high'),p.get('low')] for p in(x['properties'] for x in json.loads(b)['features'])];json.dump(o,open(f,'w'));print(d,len(o),len(b),flush=True)
        time.sleep(1)
