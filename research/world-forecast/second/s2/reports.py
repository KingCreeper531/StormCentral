# The stations' hourly reports from NOAA's GHCNh, one file a station and year. reports.py REGIONFOLDER FROM (YYYY-MM-DD) YEAR [YEAR]
import sys,json,os,io,time,requests,pandas as pd,pyarrow.parquet as pq
from concurrent.futures import ThreadPoolExecutor
B='https://www.ncei.noaa.gov/oa/global-historical-climatology-network/hourly/access/by-year/%s/parquet/GHCNh_%s_%s.parquet'; os.makedirs('obs',exist_ok=True); K=['DATE','temperature','temperature_Quality_Code','wind_speed','wind_speed_Quality_Code']
def one(p):
    o=[]
    for y in sys.argv[3:]:
        for a in range(4):
            r=requests.get(B%(y,p['id'],y),timeout=90)
            if r.status_code in(200,404): break
            time.sleep(3+5*a)
        if r.status_code==404: print('no file',p['id'],y); continue
        r.raise_for_status(); d=pq.ParquetFile(io.BytesIO(r.content)).read(K).to_pandas(); d['DATE']=pd.to_datetime(d.DATE); o.append(d[d.DATE>=sys.argv[2]])
    if o: pd.concat(o,ignore_index=True).to_pickle(f"obs/{p['id']}.pkl")
P=json.load(open(f'{sys.argv[1]}/places.json'))['P']
with ThreadPoolExecutor(4) as ex: list(ex.map(one,P))
print('files',len(os.listdir('obs')))
