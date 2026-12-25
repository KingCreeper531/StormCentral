"""Collects the live service's own past best match for the second count, instead of `next_test.py WORK previous FROM TO`.
  fetch_previous.py WORK FROM TO
Asks for the same values as the frozen program and leaves the same files for its `score`, but in small pieces, one at a time and
with pauses: previous-runs-api cut long requests off and then refused more (25 December 2026). It stops at a refusal and goes
on where it was when started again, on another day if need be. Files are only put together once every piece is there."""
import sys,os,json,time,datetime as dt,urllib.request as ur,urllib.error as ue
W=sys.argv[1]; A,B=map(dt.date.fromisoformat,sys.argv[2:4]); P=json.load(open(f'{os.path.dirname(os.path.abspath(__file__))}/places.json'))
PLACES,DAYS,PAUSE=2,10,6; KEYS=['time']+[f'temperature_2m_previous_day{d}' for d in range(1,6)]
first,last=A-dt.timedelta(1),B+dt.timedelta(1); parts=[]
while first<=last: parts.append((first,min(first+dt.timedelta(DAYS-1),last))); first+=dt.timedelta(DAYS)
os.makedirs(f'{W}/previous/pieces',exist_ok=True); lost=0
piece=lambda i,a:f'{W}/previous/pieces/{i}_{a}.json'
def save(f,x): json.dump(x,open(f+'.new','w')); os.replace(f+'.new',f)
for i in range(0,len(P),PLACES):
    for a,b in parts:
        if os.path.exists(piece(i,a)): continue
        q='latitude='+','.join(str(p['lat']) for p in P[i:i+PLACES])+'&longitude='+','.join(str(p['lon']) for p in P[i:i+PLACES])+'&hourly='+','.join(KEYS[1:])+f'&start_date={a}&end_date={b}&timeformat=unixtime'
        while True:
            try: x=json.load(ur.urlopen('https://previous-runs-api.open-meteo.com/v1/forecast?'+q,timeout=30)); break
            except ue.HTTPError as e: sys.exit(f'refused at {i} {a}: {e.code} {e.read()[:150]}. Start it again in some hours.')
            except OSError as e:
                lost+=1
                if lost>=3: sys.exit(f'cut off three times, last at {i} {a}: {e!r}. Start it again in some hours.')
                time.sleep(120)
        x=x if isinstance(x,list) else [x]; assert len(x)==len(P[i:i+PLACES]) and all(len(y['hourly'][k])==24*((b-a).days+1) for y in x for k in KEYS)
        save(piece(i,a),x); time.sleep(PAUSE)
    print(i+PLACES,'of',len(P),flush=True)
for i in range(0,len(P),10):
    out=[]
    for j in range(i,min(i+10,len(P)),PLACES):
        got=[json.load(open(piece(j,a))) for a,_ in parts]
        for n in range(len(got[0])): out.append(dict(hourly={k:sum((g[n]['hourly'][k] for g in got),[]) for k in KEYS}))
    save(f'{W}/previous/{i}_{A}_{B}.json',out)
print('complete')
