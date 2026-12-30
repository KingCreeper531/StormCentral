import json,time,os,gzip,urllib.request as U,urllib.error
S=json.load(open('st.json')); V='temperature_2m,weather_code,snowfall,precipitation'
R={'2021':[('2021-11-01','2021-12-31')]}
import datetime as D
import sys
for y in sys.argv[1:]:
    for k,(la,lo,_) in S.items():
        for a,b in R[y]:
            f=f'om/{k}-{a}.json.gz'
            if os.path.exists(f): continue
            m='best_match' if y=='2021' else 'best_match,ncep_nbm_conus'
            u=f'https://historical-forecast-api.open-meteo.com/v1/forecast?latitude={la}&longitude={lo}&start_date={a}&end_date={b}&hourly={V}&models={m}&timeformat=unixtime'
            t0=time.time()
            for w in(5,20,300,900,1800,3600):
                try:
                    d=U.urlopen(U.Request(u,headers={'User-Agent':'weather-page-test'}),timeout=40).read(); json.loads(d)['hourly']; gzip.open(f,'wb').write(d); break
                except urllib.error.HTTPError as e: print(f,e.code,e.read()[:200],flush=True); time.sleep(w)
                except Exception as e: print(f,repr(e)[:100],flush=True); time.sleep(w)
            n=(D.date.fromisoformat(b)-D.date.fromisoformat(a)).days/14; time.sleep(max(0,n*.8-(time.time()-t0)))
    print('DONE',y,flush=True)
