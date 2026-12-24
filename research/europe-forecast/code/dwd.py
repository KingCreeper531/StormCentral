# German hourly gauges (DWD open data) near the German airports -> hourly rain on the run axis
import json,re,io,zipfile,urllib.request as u,numpy as np,datetime as dt,time
B='https://opendata.dwd.de/climate_environment/CDC/observations_germany/climate/hourly/precipitation/recent/'
def get(x):
    for k in range(6):
        try: return u.urlopen(x,timeout=40).read()
        except OSError as e: err=e; time.sleep(2+3*k)
    raise err
st=json.load(open('w/sel.json')); el=json.load(open('w/meta.json'))['el']
ls=get(B).decode(); have=set(re.findall(r'stundenwerte_RR_(\d{5})_akt.zip',ls)); t=get(B+'RR_Stundenwerte_Beschreibung_Stationen.txt').decode('latin1').splitlines()[2:]
S=[(l[:5],float(x[3]),float(x[4]),float(x[5])) for l in t for x in [l.split()] if len(x)>5 and l[:5] in have]
G=np.full((len(st),358*24),np.nan,np.float32); base=dt.datetime(2026,1,1); n=0
for i,s in enumerate(st):
    c=[(np.hypot((a[2]-s['lat'])*111.2,(a[3]-s['lon'])*111.2*np.cos(np.radians(s['lat']))),a) for a in S if abs(a[1]-el[i])<150]
    if not c or min(c)[0]>12: continue
    km,a=min(c); z=zipfile.ZipFile(io.BytesIO(get(B+f'stundenwerte_RR_{a[0]}_akt.zip'))); f=[x for x in z.namelist() if x.startswith('produkt')][0]
    for l in z.read(f).decode('latin1').splitlines()[1:]:
        if ';2026' not in l.replace(' ',''): continue
        p=[x.strip() for x in l.split(';')]; h=int((dt.datetime.strptime(p[1],'%Y%m%d%H')-base).total_seconds()//3600)
        if 0<=h<G.shape[1] and float(p[3])>-900: G[i,h]=float(p[3])
    n+=1; print(s['id'],a[0],round(float(km),1),int(np.isfinite(G[i,-28*24:]).sum()),flush=True); time.sleep(.3)
np.savez_compressed('w/dwd.npz',G=G); print(n)
