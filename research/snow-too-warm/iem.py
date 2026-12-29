import json,time,os,gzip,urllib.request as U
ids=list(json.load(open('st.json')))
for y in(2022,2026):
    for m in(1,2,3,4,10,11,12):
        n=(y+(m==12),m%12+1,1) if (y,m)!=(2026,12) else (2026,12,24)
        for k in range(0,240,80):
            f=f'iem/{y}-{m:02}-{k}.csv.gz'
            if os.path.exists(f): continue
            s=''.join(f'&station={x[1:]}' for x in ids[k:k+80]); u=f'https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?data=wxcodes&data=tmpc&year1={y}&month1={m}&day1=1&year2={n[0]}&month2={n[1]}&day2={n[2]}&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&report_type=3&report_type=4{s}'
            for w in(30,60,120,300,600):
                try:
                    d=U.urlopen(U.Request(u,headers={'User-Agent':'weather-page-test'}),timeout=300).read(); assert d.count(b'\n')>1000,d[:100]; gzip.open(f,'wb').write(d); print(f,len(d),flush=True); break
                except Exception as e: print(f,repr(e)[:90],flush=True); time.sleep(w)
            time.sleep(12)
print('DONE',flush=True)
