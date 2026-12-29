# Draw the stations by RULE.md: farthest point, a station that doesn't report on 80 % of the open days is skipped.
import pandas as pd,numpy as np,hashlib,requests,io,json,sys,warnings
from concurrent.futures import ThreadPoolExecutor
from timezonefinder import TimezoneFinder
warnings.filterwarnings('ignore')
REG={'Canada':'CA','Mexico, Central America, Caribbean':'MX GT BZ SV HN NI CR PA CU JM HT DO PR BS BB TT LC VC GD AG DM KN AW CW MQ GP KY TC VG VI BM SX BQ','Brazil':'BR','Rest of South America':'AR CL UY PY BO PE EC CO VE GY SR GF FK','Turkey, Caucasus, Iran, Iraq, Levant':'TR GE AM AZ IR IQ SY LB IL JO PS CY','Arabian peninsula, North Africa':'SA YE OM AE QA BH KW EG LY TN DZ MA EH','West and Central Africa':'MR ML NE TD SD SN GM GW GN SL LR CI BF GH TG BJ NG CM CF GQ GA CG CD ST CV AO SS','East and southern Africa':'ET ER DJ SO KE UG RW BI TZ MZ MW ZM ZW BW NA ZA LS SZ MG MU RE SC KM YT','India and neighbours':'IN PK BD NP LK BT MV AF','South-east Asia':'TH VN LA KH MM MY SG ID PH BN TL','China, Mongolia, Korea, Japan, Taiwan':'CN MN KR KP JP TW HK MO','Russia, Kazakhstan, Central Asia':'RU KZ UZ TM KG TJ','Australia, New Zealand, Pacific':'AU NZ PG FJ NC VU SB WS TO PF GU MP PW FM MH KI NR TV CK NU WF AS'}
C2R={c:r for r,cs in REG.items() for c in cs.split()}
B="https://www.ncei.noaa.gov/oa/global-historical-climatology-network/hourly/access/by-year/2026/parquet/GHCNh_%s_2026.parquet"
g=pd.read_csv('g2026.csv',dtype={'id':str},keep_default_na=False); g['lat']=g.LATITUDE.astype(float);g['lon']=g.LONGITUDE.astype(float);g['el']=pd.to_numeric(g.ELEVATION,errors='coerce')
g['region']=g.ISO_CODE.map(C2R); g=g[g.region.notna()&g.el.notna()&(g.el>-500)&(g.el<2500)&~((g.lat==0)&(g.lon==0))]
tf=TimezoneFinder(); S=requests.Session()
KEEP=['DATE']+[a+b for a in('temperature','dew_point_temperature','wind_speed','wind_gust','precipitation','precipitation_3_hour','precipitation_6_hour','precipitation_12_hour','precipitation_24_hour') for b in('','_Quality_Code','_Measurement_Code','_Report_Type')]
def load(i):
    f=f'obs/{i}.pkl'
    try: return pd.read_pickle(f)
    except FileNotFoundError: pass
    for k in range(3):
        try: r=S.get(B%i,timeout=90); r.raise_for_status(); break
        except Exception as e: err=e
    else: return None
    import pyarrow.parquet as pq
    p=pq.ParquetFile(io.BytesIO(r.content)); d=p.read([c for c in KEEP if c in p.schema_arrow.names]).to_pandas(); d['DATE']=pd.to_datetime(d.DATE); d=d[d.DATE>='2026-09-25'].reset_index(drop=True); d.to_pickle(f); return d
def rate(row):
    d=load(row.id)
    if d is None: return None
    tz=tf.timezone_at(lat=row.lat,lng=row.lon) or 'UTC'
    t=pd.to_numeric(d.temperature,errors='coerce'); x=d.DATE[t.notna()].drop_duplicates().dt.tz_localize('UTC').dt.tz_convert(tz)
    n=0
    for day,v in x.groupby(x.dt.date):
        if not(pd.Timestamp('2026-10-01').date()<=day<=pd.Timestamp('2026-11-27').date()): continue
        h=np.sort((v.dt.hour+v.dt.minute/60).values)
        if len(h)>=8 and np.max(np.diff(np.r_[h[-1]-24,h,h[0]+24]))<=3.01: n+=1
    return n/58,tz,str(d.DATE.max())
def dist(a,b,la,lo):
    r=np.pi/180; return 6371*np.arccos(np.clip(np.sin(a*r)*np.sin(la*r)+np.cos(a*r)*np.cos(la*r)*np.cos((b-lo)*r),-1,1))
def region(r):
    q=g[g.region==r].reset_index(drop=True); hs=[hashlib.sha256(i.encode()).hexdigest() for i in q.id]
    q=q.assign(h=hs).sort_values('h').reset_index(drop=True); m=np.full(len(q),np.inf); alive=np.ones(len(q),bool); out=[];tried=[]
    while len(out)<40 and alive.any():
        k=int(np.argmax(np.where(alive,m,-1))) ; alive[k]=False; row=q.loc[k]; z=rate(row)
        if z is None: tried.append((row.id,row.ISO_CODE,None)); continue
        tried.append((row.id,row.ISO_CODE,round(z[0],2)))
        if z[0]<.8: continue
        out.append(dict(id=row.id,name=row.NAME.strip(),country=row.ISO_CODE,region=r,lat=row.lat,lon=row.lon,el=row.el,icao=row.ICAO,wmo=row.WMO_ID,tz=z[1],rate=round(z[0],2),last=z[2],kept_away=len(out)%2==1))
        m=np.minimum(m,dist(row.lat,row.lon,q.lat.values,q.lon.values))
    print(r,'candidates',len(q),'tried',len(tried),'drawn',len(out),flush=True); return out,tried
if __name__=='__main__':
    with ThreadPoolExecutor(4) as ex: R=list(ex.map(region,REG))
    pd.DataFrame([x for o,_ in R for x in o]).to_csv('stations.csv',index=False); pd.DataFrame([x for _,t in R for x in t],columns=['id','country','rate']).to_csv('tried.csv',index=False)
