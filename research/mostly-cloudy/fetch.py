import json,math,csv,io,time,sys,datetime as dt,urllib.request as ur,urllib.parse as up
from concurrent.futures import ThreadPoolExecutor
import numpy as np, s3fs
from omfiles import OmFileReader
P=json.load(open('places.json')); IDS=[s for v in P.values() for s in v]; UTC=dt.timezone.utc
DAYS=[dt.datetime(2026,m,d,tzinfo=UTC) for m in(1,4,7,10,12) for d in range(10,17)]; H=[int((d+dt.timedelta(hours=h)).timestamp()//3600) for d in DAYS for h in range(0,24,3)]
def get(u):
    for a in range(5):
        try: return ur.urlopen(u,timeout=120).read().decode()
        except OSError: time.sleep(3+5*a)
    raise SystemExit('no answer '+u[:90])
try: S=json.load(open('cl_st.json'))
except OSError:
    S={}
    nets={'KBOS':'MA','KJFK':'NY','KPHL':'PA','KBUF':'NY','KBDL':'CT','KPWM':'ME','KATL':'GA','KCLT':'NC','KMIA':'FL','KTPA':'FL','KBNA':'TN','KRDU':'NC','KORD':'IL','KDTW':'MI','KCLE':'OH','KSTL':'MO','KIND':'IN','KMKE':'WI','KDFW':'TX','KIAH':'TX','KMSY':'LA','KSAT':'TX','KMEM':'TN','KOKC':'OK','KMSP':'MN','KOMA':'NE','KMCI':'MO','KFSD':'SD','KBIS':'ND','KICT':'KS','KDEN':'CO','KSLC':'UT','KBOI':'ID','KBIL':'MT','KABQ':'NM','KGEG':'WA','KPHX':'AZ','KLAS':'NV','KTUS':'AZ','KELP':'TX','KSAN':'CA','KLAX':'CA','KSFO':'CA','KSEA':'WA','KPDX':'OR','KSMF':'CA','KRNO':'NV','KFAT':'CA'}
    for n in sorted(set(nets.values())):
        for f in json.loads(get(f'https://mesonet.agron.iastate.edu/geojson/network/{n}_ASOS.geojson'))['features']:
            k='K'+f['id']
            if nets.get(k)==n: S[k]=[*f['geometry']['coordinates'][:2],f['properties']['elevation']]
    json.dump(S,open('cl_st.json','w'))
assert set(S)==set(IDS),set(IDS)-set(S)
def lcc(r,l1,l2,l0,lon0):
    k=math.radians; a,b=k(l1),k(l2); n=math.sin(a) if l1==l2 else math.log(math.cos(a)/math.cos(b))/math.log(math.tan(math.pi/4+b/2)/math.tan(math.pi/4+a/2)); F=math.cos(a)*math.tan(math.pi/4+a/2)**n/n; r0=r*F/math.tan(math.pi/4+k(l0)/2)**n
    return lambda lat,lon:((lambda q,t:(q*math.sin(t),r0-q*math.cos(t)))(r*F/math.tan(math.pi/4+k(lat)/2)**n,n*k(lon-lon0)))
G={'ncep_hrrr_conus':(lcc(6371229,38.5,38.5,0.0001,-97.5),21.137995,-122.72,3000,145),'ncep_nbm_conus':(lcc(6371200,25,25,0.0001,-95),19.228985,-126.27699,2539.703,313)}
fs=s3fs.S3FileSystem(anon=True,default_block_size=65536,default_cache_type='none')
def model(m):
    f,la,lo,dx,L=G[m]; x0,y0=f(la,lo); ij={}
    with OmFileReader.from_fsspec(fs,f'openmeteo/data/{m}/static/HSURF.om') as h:
        off=[]
        for s,(lon,lat,el) in S.items():
            x,y=f(lat,lon); i,j=round((x-x0)/dx),round((y-y0)/dx); ij[s]=(j,i); off.append(float(np.squeeze(h[j:j+1,i:i+1]))-el)
        print(m,h.shape,'ground minus airport, m: middle',round(np.median(np.abs(off))),'largest',round(max(map(abs,off))),flush=True)
    out={}
    def one(c):
        want=[h for h in H if h//L==c]; r={}
        with OmFileReader.from_fsspec(fs,f'openmeteo/data/{m}/cloud_cover/chunk_{c}.om') as o:
            for s,(j,i) in ij.items():
                v=np.squeeze(o[j:j+1,i:i+1,0:L])
                for h in want: r[f'{s} {h}']=None if np.isnan(v[h-c*L]) else round(float(v[h-c*L]),1)
        return r
    with ThreadPoolExecutor(6) as ex:
        for r in ex.map(one,sorted({h//L for h in H})): out.update(r)
    return out
def reports():
    out={}
    for m in(1,4,7,10,12):
        for i in range(0,48,8):
            q=[('station',s[1:]) for s in IDS[i:i+8]]+[('data','metar'),('sts',f'2026-{m:02}-09T23:30Z'),('ets',f'2026-{m:02}-16T23:59Z'),('tz','Etc/UTC'),('format','onlycomma'),('latlon','no'),('missing','empty'),('report_type','3'),('report_type','4')]
            for r in csv.DictReader(io.StringIO(get('https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?'+up.urlencode(q)))):
                t=dt.datetime.strptime(r['valid'],'%Y-%m-%d %H:%M').replace(tzinfo=UTC).timestamp()/3600; h=round(t)
                if h%3==0 and abs(t-h)<=1/3:
                    k=f"K{r['station']} {h}"
                    if k not in out or abs(out[k][0]-h)>abs(t-h): out[k]=[t,r['metar']]
            time.sleep(1)
    return out
W=sys.argv[1]; json.dump(reports() if W=='reports' else model(W),open(f'cl_{W}.json','w')); print(W,len(json.load(open(f'cl_{W}.json'))),'of',len(H)*48)
