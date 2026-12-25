# the live service's own past best match, temperature, days 1-5; 60 airports, 2026-02-10 to 2026-10-06 and then the autumn choosing days
import json,os,time,sys,urllib.request as u,numpy as np,datetime as dt
st=json.load(open('w/sel.json')); M=json.load(open('w/meta.json')); z=np.load('w/season.npz'); have=np.isfinite(z['O_hi'][:,:,1]).mean(0)>.85
H=np.load('w/daily.npz')['O_hi'][:49,:,1]; have&=np.isfinite(H).mean(0)>.8
rng=np.random.default_rng(5); pick=[]
for r,n in(('eu',22),('d2',16),('nor',12),('dmi',6),('aro',3),('knmi',1)): c=[k for k in range(270) if M['rec'][k]==r and have[k]]; pick+=sorted(rng.choice(c,min(n,len(c)),replace=False).tolist())
json.dump(pick,open('w/live/pick.json','w')); n=0
# weight: 5 variables = half a call for every two weeks; 60 places x 240 days /14 x 1 (at least one call each two weeks) = ~1,030
import datetime as dt
S=[dt.date(2026,2,10)+dt.timedelta(14*k) for k in range(18)]; D=[(str(x),str(min(x+dt.timedelta(13),dt.date(2026,10,7)))) for x in S if x<=dt.date(2026,10,7)]; used=0; no=0; os.makedirs('w/live/p2',exist_ok=True)
rng.shuffle(pick)
for i in range(0,len(pick),4):
    for j,(A,B) in enumerate(D):
        b=pick[i:i+4]; f=f'w/live/p2/{i}_{j}.json'
        if os.path.exists(f): continue
        q='latitude='+','.join(str(st[k]['lat']) for k in b)+'&longitude='+','.join(str(st[k]['lon']) for k in b)+'&hourly='+','.join(f'temperature_2m_previous_day{d}' for d in(1,2,3,4,5))+f'&start_date={A}&end_date={B}&timeformat=unixtime'
        t0=time.time()
        while True:
            try: r=u.urlopen('https://previous-runs-api.open-meteo.com/v1/forecast?'+q,timeout=30).read(); d=json.loads(r); json.dump(dict(places=b,data=d if isinstance(d,list) else [d]),open(f,'w')); used+=len(b); break
            except u.HTTPError as e:
                m=e.read()[:160]; no+=1; print(dt.datetime.utcnow(),'refused',e.code,m,flush=True)
                if b'concurrent' not in m or no>2: print('stopped, calls about',used); sys.exit()
                time.sleep(600)
            except OSError as e:
                no+=.34; print(repr(e)[:60],round(time.time()-t0),flush=True)
                if no>3: print('stopped, calls about',used); sys.exit()
                time.sleep(90)
        time.sleep(3)
    print(i,'calls about',used,flush=True)
print('done')
