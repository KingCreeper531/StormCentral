"""The square of every model for every place, as Open-Meteo picks it. -> data/models/cb/pick.npz, places.json"""
import json,re,numpy as np,fsspec,random
from omfiles import OmFileReader
from scipy.spatial import cKDTree
import pyproj
FS=fsspec.filesystem('s3',anon=True)
T=json.load(open('data/models/truth.json'));random.seed(5);P={}
C="45.4,-71.9;46.35,-72.55;48.4,-71.1;44.2,-76.5;44.4,-79.7;44.3,-78.3;42.97,-82.4;46.5,-84.3;46.3,-79.45;48.47,-81.3;45.95,-66.65;45.3,-66.1;46.25,-63.1;46.15,-60.2;49.9,-119.5;50.7,-120.3;49.15,-123.9;49.05,-122.3;53.9,-122.75;52.3,-113.8;49.7,-112.8;50.0,-110.7;55.2,-118.8;56.7,-111.4;53.2,-105.75;50.4,-105.5;49.85,-99.95;48.45,-68.5;50.2,-66.4;48.95,-54.6;49.5,-119.6;49.5,-115.75;45.35,-63.3;43.85,-66.1;49.77,-94.5;48.1,-77.8"
CITY=[tuple(map(float,x.split(','))) for x in C.split(';')]
old=set(json.load(open('data/models/ca/places.json')))|set(json.load(open('data/models/places.json')))
for c in CITY:
    q=[i for i,v in T.items() if v['region']=='Canada' and i not in P and i not in old and sum('PRCP' in x for x in v['d'].values())>=70]
    q.sort(key=lambda i:(T[i]['lat']-c[0])**2+((T[i]['lon']-c[1])*.7)**2); n=0
    for i in q[:2]:
        if (T[i]['lat']-c[0])**2+((T[i]['lon']-c[1])*.7)**2<.5: P[i]={k:T[i][k] for k in('lat','lon','elev','name','region')}; n+=1
    if not n: print('no station near',c)
ids=sorted(P); la=np.array([P[i]['lat'] for i in ids]);lo=np.array([P[i]['lon'] for i in ids]);el=np.array([P[i]['elev'] for i in ids])
el=np.where(el<-900,np.nan,el)
json.dump(P,open('data/models/cb/places.json','w')); print(len(ids),__import__('collections').Counter(P[i]['region'] for i in ids))
f=lambda a,b:np.c_[np.cos(np.radians(a))*np.cos(np.radians(b)),np.cos(np.radians(a))*np.sin(np.radians(b)),np.sin(np.radians(a))]
S=dict(ncep_aigfs025='ncep_gfs025',ncep_hgefs025_ensemble_mean='ncep_gfs025',dwd_aicon_global_native='dwd_icon_global_native')
M="ecmwf_ifs ncep_gfs013 ncep_nbm_conus ncep_rrfs_conus ncep_rrfs_north_america".split()
out={}
for m in M:
    s=S.get(m,m); H=np.asarray(OmFileReader(f'data/models/static/{s}.om')[:],dtype='f4'); ny,nx=H.shape; j=json.loads(FS.cat(f'openmeteo/data/{m}/static/meta.json')); w=j.get('crs_wkt','')
    flat=False
    if s=='ecmwf_ifs':
        x,_=np.polynomial.legendre.leggauss(2560); lat=np.degrees(np.arcsin(x))[::-1]; n=np.array([20+4*min(k,2559-k) for k in range(2560)])
        LA=np.repeat(lat,n); LO=np.concatenate([np.arange(k)*360/k for k in n]); flat=True
    elif 'native' in s:
        r=OmFileReader(f'data/models/static/{s}.co'); LA,LO=(np.asarray(r.get_child_by_name(n)[:]).ravel() for n in('lat','lon')); flat=True
        if abs(LA).max()>90.1: LA,LO=LO,LA
    else:
        b=[float(v) for v in re.search(r'BBOX\[([^\]]*)\]',w).group(1).split(',')]
        if 'METHOD' not in w:
            LA=np.repeat(np.linspace(b[0],b[2],ny),nx); LO=np.tile(np.linspace(b[1],b[3],nx),ny)
        else:
            if 'ob_tran' in w:
                g=lambda k:float(re.search(rf'PARAMETER\["{k}",([-0-9.]+)',w).group(1)); pr=pyproj.Proj(f"+proj=ob_tran +o_proj=longlat +o_lon_p={g('o_lon_p')} +o_lat_p={g('o_lat_p')} +lon_0={g('lon_0')} +a=6371229 +b=6371229 +to_meter=0.0174532925199433")
                fw=lambda lo,la:pr(lo,la); iv=lambda x,y:pr(x,y,inverse=True)
            else:
                g=lambda k:float(re.search(rf'PARAMETER\["{k}",([-0-9.]+)',w).group(1)); pr=pyproj.Proj(f"+proj=lcc +lat_1={g('Latitude of 1st standard parallel')} +lat_2={g('Latitude of 2nd standard parallel')} +lat_0={g('Latitude of false origin')} +lon_0={g('Longitude of false origin')} +R=6371229")
                fw=lambda lo,la:pr(lo,la); iv=lambda x,y:pr(x,y,inverse=True)
            x0,y0=fw(b[1],b[0]);x1,y1=fw(b[3],b[2]); X,Y=np.meshgrid(np.linspace(x0,x1,nx),np.linspace(y0,y1,ny)); LO,LA=iv(X.ravel(),Y.ravel())
    h=H.ravel(); d,k=cKDTree(f(LA,LO)).query(f(la,lo),k=9 if flat else 1); d*=6371
    I=[];HH=[];D=[]
    for i in range(len(ids)):
        if flat: c=k[i]; near=c[0]; ring=c; dd=d[i][0]
        else:
            near=k[i]; y,x=divmod(near,nx); ring=[yy*nx+xx for yy in range(max(0,y-1),min(ny,y+2)) for xx in range(max(0,x-1),min(nx,x+2))]; dd=d[i]
        e=el[i] if el[i]==el[i] else h[near]
        c=near
        if not(h[near]>-900 and abs(h[near]-e)<=100):
            g=[q for q in ring if h[q]>-900]
            if g: c=min(g,key=lambda q:abs(h[q]-e))
        I.append(c);HH.append(h[c] if h[c]>-900 else e);D.append(dd)
    out[m+'_i']=np.array(I);out[m+'_h']=np.array(HH);out[m+'_d']=np.array(D)
    ok=np.array(D)<40; print(m,H.shape,'inside',int(ok.sum()),'height off, middle',round(float(np.nanmedian(np.abs(np.array(HH)-el)[ok])),1),'corr',round(float(np.corrcoef(np.array(HH)[ok&np.isfinite(el)],el[ok&np.isfinite(el)])[0,1]),4),'km',round(float(np.median(np.array(D)[ok])),1),flush=True)
np.savez('data/models/cb/pick.npz',ids=ids,la=la,lo=lo,el=el,**out)
