"""Forecasts and what came, from Iowa State's archive, one request at a time. python3 get.py <folder> <year> [<year> ...]"""
import csv, io, os, subprocess, sys, time
OUT, YEARS = sys.argv[1], [int(y) for y in sys.argv[2:]]
B = 'https://mesonet.agron.iastate.edu/cgi-bin/request/'
P = list(csv.DictReader(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'places.csv'))))
os.makedirs(OUT, exist_ok=True)
def get(url):
    for k in range(4):
        r = subprocess.run(['curl', '-sS', '-f', '-m', '290', url], capture_output=True, text=True)
        if r.returncode == 0 and ',' in r.stdout[:300]: return r.stdout
        time.sleep(15 * (k + 1))
    print('FAILED', url, r.stderr[:100], flush=True)
def keep(name, make):
    path = f'{OUT}/{name}'
    if os.path.exists(path): return
    rows = make()
    if rows is None: return
    with open(path + '.part', 'w') as f: f.write('\n'.join(rows) + '\n')
    os.rename(path + '.part', path); print(name, len(rows), flush=True); time.sleep(1)
for p in P:
    s, st = p['station'], p['state']
    def usual():
        t = get(f'{B}daily.py?network={st}_ASOS&stations={s}&year1=1991&month1=1&day1=1&year2=2020&month2=12&day2=31&var=max_temp_f&var=min_temp_f&na=blank&format=csv')
        return t and [','.join(l.split(',')[1:4]) for l in t.splitlines()[1:]]
    keep(f'{s}-usual.csv', usual)
    def usualrain():
        t = get(f'{B}hourlyprecip.py?network={st}_ASOS&station={s}&year1=2011&month1=1&day1=1&year2=2021&month2=1&day2=1&tz=UTC&lalo=0&st=0')
        return t and [f'{l.split(",")[2][:13]},{l.split(",")[3]}' for l in t.splitlines()[1:] if l.count(',') == 3]
    keep(f'{s}-usualrain.csv', usualrain)
    for y in YEARS:
        def forecast():
            t = get(f'{B}mos.py?station=K{s}&model=NBE&year1={y}&month1=1&day1=1&hour1=0&year2={y+1}&month2=1&day2=1&hour2=0&format=csv')
            if not t: return
            return [','.join([r['runtime'][:13], r['ftime'][:13], r['txn'], r['xnd'], r['p12']]) for r in csv.DictReader(io.StringIO(t)) if r['runtime'][11:13] == '01' and r['ftime'][:13] <= f'{y+1}-01-01 00']
        def day():
            t = get(f'{B}daily.py?network={st}_ASOS&stations={s}&year1={y}&month1=1&day1=1&year2={y}&month2=12&day2=31&var=max_temp_f&var=min_temp_f&na=blank&format=csv')
            return t and [','.join(l.split(',')[1:4]) for l in t.splitlines()[1:]]
        def rain():
            t = get(f'{B}hourlyprecip.py?network={st}_ASOS&station={s}&year1={y}&month1=1&day1=1&year2={y+1}&month2=1&day2=1&tz=UTC&lalo=0&st=0')
            return t and [f'{l.split(",")[2][:13]},{l.split(",")[3]}' for l in t.splitlines()[1:] if l.count(',') == 3]
        keep(f'{s}-{y}-forecast.csv', forecast); keep(f'{s}-{y}-day.csv', day); keep(f'{s}-{y}-rain.csv', rain)
print('DONE', flush=True)
