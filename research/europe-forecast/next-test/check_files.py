"""Whether what the test needs arrives: files and reports are counted, no temperature is read. Nothing here can tell how anybody's forecast does.
  check_files.py FROM TO [reports]     the days forecast, both included; runs that can't be there yet are left out
Runs: whether meta.json and temperature_2m.om of each run are in Open-Meteo's bucket on AWS (their sizes are asked for, not their contents).
Reports: for how many of the places' airports a day has a report near at least 90 % of its hours (UTC days, so about the test's own rule)."""
import sys,json,os,csv,io,time,datetime as dt,urllib.request as ur,urllib.parse as up,urllib.error
from concurrent.futures import ThreadPoolExecutor
A,B=map(dt.date.fromisoformat,sys.argv[1:3]); HERE=os.path.dirname(os.path.abspath(__file__)); P=json.load(open(f'{HERE}/places.json')); UTC=dt.timezone.utc; now=dt.datetime.now(UTC)
NAMES={'ifs':'ecmwf_ifs','aifs':'ecmwf_aifs025_single','eu':'dwd_icon_eu_native','glo':'dwd_icon_global_native','d2':'dwd_icon_d2_native','uk2':'ukmo_uk_deterministic_2km','ukg':'ukmo_global_deterministic_10km','nor':'metno_nordic_pp','knmi':'knmi_harmonie_arome_netherlands','dmi':'dmi_harmonie_arome_europe','arp':'meteofrance_arpege_europe','aro':'meteofrance_arome_france_hd'}
day=lambda d:dt.datetime(d.year,d.month,d.day,tzinfo=UTC)
first=day(A-dt.timedelta(6)); runs=[first+dt.timedelta(hours=12*k) for k in range(2*((B-A).days+7))]; runs=[r for r in runs if r+dt.timedelta(hours=12)<now]

def size(url):
    for a in range(4):
        try: return int(ur.urlopen(ur.Request(url,method='HEAD'),timeout=30).headers['Content-Length'])
        except urllib.error.HTTPError as e:
            if e.code in(403,404): return 0
        except OSError: pass
        time.sleep(1+2*a)
    return None
def there(q):
    m,r=q; b=f'https://openmeteo.s3.amazonaws.com/data_run/{NAMES[m]}/{r:%Y/%m/%d/%H}00Z/'; return q,[size(b+f) for f in('meta.json','temperature_2m.om')]
with ThreadPoolExecutor(8) as ex: got=dict(ex.map(there,[(m,r) for m in NAMES for r in runs]))
print(f'{len(runs)} runs of 00 and 12 UTC, {runs[0]:%d %b %H} to {runs[-1]:%d %b %H} UTC')
for m in NAMES:
    s=[(r,got[m,r]) for r in runs]; full=[x[1] for r,x in s if all(x)]; mid=sorted(full)[len(full)//2] if full else 0
    lack=[f'{r:%d %b %H}'+(' (not known)' if None in x else '') for r,x in s if not all(x)]; small=[f'{r:%d %b %H}' for r,x in s if all(x) and x[1]<.8*mid]
    print(f'{m:5}{len(full):4} of {len(s)}  usually {mid/1e6:6.1f} MB'+(f'  missing: {", ".join(lack)}' if lack else '')+(f'  much smaller: {", ".join(small)}' if small else ''))

if 'reports' in sys.argv[3:]:
    last=min(B,(now-dt.timedelta(hours=26)).date()); days=[A+dt.timedelta(k) for k in range((last-A).days+1)]; hours={}
    for i in range(0,len(P),6) if days else []:
        # Only the times: whether it's a temperature is asked as "is there anything", its figure isn't looked at.
        q=[('station',p['id']) for p in P[i:i+6]]+[('data','tmpc'),('sts',f'{A}T00:00Z'),('ets',f'{last+dt.timedelta(1)}T00:30Z'),('tz','Etc/UTC'),('format','onlycomma'),('latlon','no'),('missing','empty')]
        for a in range(5):
            try: text=ur.urlopen('https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?'+up.urlencode(q),timeout=120).read().decode(); break
            except OSError: time.sleep(8*(a+1)); text=''
        for r in csv.DictReader(io.StringIO(text)):
            if not r['tmpc']: continue
            t=dt.datetime.strptime(r['valid'],'%Y-%m-%d %H:%M'); h=t.replace(minute=0)+dt.timedelta(hours=t.minute>=30)
            if abs((t-h).total_seconds())<=35*60: hours.setdefault((r['station'],h.date()),set()).add(h.hour)
        time.sleep(1)
    for d in days: print(f'{d}: {sum(len(hours.get((p["id"],d),()))>=22 for p in P)} of {len(P)} places with reports for at least 22 of 24 hours (150 needed)')
