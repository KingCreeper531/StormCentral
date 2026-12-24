# The last three hours of Canada's radar composite (all its server keeps), each scan once, one a second.
import re,os,time,urllib.request,datetime as dt
B='https://geo.weather.gc.ca/geomet?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=RADAR_1KM_RRAI&STYLES=&CRS=EPSG:3857&FORMAT=image/png&TRANSPARENT=TRUE&BBOX=-15750000,5040000,-5790000,9000000&WIDTH=6640&HEIGHT=2640&TIME='
get=lambda u:urllib.request.urlopen(u,timeout=90).read()
os.makedirs('data/eccc',exist_ok=True)
x=get('https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetCapabilities&layer=RADAR_1KM_RRAI').decode()
a,b=re.search(r'name="time"[^>]*>([^/<]+)/([^/<]+)/PT6M',x).groups(); t=dt.datetime.fromisoformat(a[:-1]); e=dt.datetime.fromisoformat(b[:-1])
while t<=e:
  f=f'data/eccc/{t:%Y%m%d%H%M}.png'
  if not os.path.exists(f):
    p=get(B+t.strftime('%Y-%m-%dT%H:%M:00Z'))
    if p[:4]==b'\x89PNG': open(f,'wb').write(p)
    time.sleep(1)
  t+=dt.timedelta(minutes=6)
print(a,b)
