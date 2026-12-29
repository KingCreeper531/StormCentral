import json,time,os,gzip,urllib.request as U,urllib.error
S=json.load(open('st.json')); V='temperature_2m,weather_code,snowfall,precipitation'
R={'2022':[('2022-01-01','2022-02-28'),('2022-03-01','2022-04-30'),('2022-10-01','2022-11-15'),('2022-11-16','2022-12-31')],'2026':[('2026-01-01','2026-02-28'),('2026-03-01','2026-04-30'),('2026-10-01','2026-11-15'),('2026-11-16','2026-12-23')]}
import datetime as D
import sys
for y in sys.argv[1:]:
    for k,(la,lo,_) in S.items():
        for a,b in R[y]:
            f=f'om/{k}-{a}.json.gz'
            if os.path.exists(f): continue
            m='best_match' if y=='2022' else 'best_match,ncep_nbm_conus'
            u=f'https://historical-forecast-api.open-meteo.com/v1/forecast?latitude={la}&longitude={lo}&start_date={a}&end_date={b}&hourly={V}&models={m}&timeformat=unixtime'
            t0=time.time()
            for w in(5,20,300,900,1800,3600):
                try:
                    d=U.urlopen(U.Request(u,headers={'User-Agent':'weather-page-test'}),timeout=40).read(); json.loads(d)['hourly']; gzip.open(f,'wb').write(d); break
                except urllib.error.HTTPError as e: print(f,e.code,e.read()[:200],flush=True); time.sleep(w)
                except Exception as e: print(f,repr(e)[:100],flush=True); time.sleep(w)
            n=(D.date.fromisoformat(b)-D.date.fromisoformat(a)).days/14; time.sleep(max(0,n*.8-(time.time()-t0)))
    print('DONE',y,flush=True)
