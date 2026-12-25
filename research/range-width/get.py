"""Highs and lows of NOAA's Blend (station bulletin NBE, run of 01 UTC, days 7 to 11, with their spread) and what the airports had,
from Iowa State's archive, one request at a time. Everything else in the bulletin is thrown away as it comes in.
python3 get.py <folder> <first year> <last year> [<last month of the last year>]
The second part of 2026: RUN=00 FROM=2026-05-06, the run of 00 UTC from that day on (the one of 01 UTC ends on May 5)."""
import csv, io, os, subprocess, sys, time, datetime as dt
OUT, A, Z = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); M = int(sys.argv[4]) if len(sys.argv) > 4 else 12
B = 'https://mesonet.agron.iastate.edu/cgi-bin/request/'; HERE = os.path.dirname(os.path.abspath(__file__))
P = list(csv.DictReader(open(os.path.join(HERE, '..', 'days-ahead', 'places.csv')))); os.makedirs(OUT, exist_ok=True)
RUN, FROM = os.environ.get('RUN', '01'), os.environ.get('FROM')
end = dt.date(Z + M // 12, M % 12 + 1, 1); last = end - dt.timedelta(days=1)   # no day from `end` on, neither forecast nor measured
def get(url):
    for k in range(5):
        r = subprocess.run(['curl', '-sS', '-f', '-m', '290', url], capture_output=True, text=True)
        if r.returncode == 0 and ',' in r.stdout[:300]: return r.stdout
        time.sleep(60 * (k + 1))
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
    def day():
        t = get(f'{B}daily.py?network={st}_ASOS&stations={s}&year1={A}&month1=1&day1=1&year2={last.year}&month2={last.month}&day2={last.day}&var=max_temp_f&var=min_temp_f&na=blank&format=csv')
        return t and [','.join(l.split(',')[1:4]) for l in t.splitlines()[1:]]
    keep(f'{s}-{A}-{Z}-day.csv', day)
    for y in range(A, Z + 1):
        def forecast():
            b, e = dt.date.fromisoformat(FROM) if FROM else dt.date(y, 1, 1), min(dt.date(y + 1, 1, 1), end)
            t = get(f'{B}mos.py?station=K{s}&model=NBE&year1={b.year}&month1={b.month}&day1={b.day}&hour1=0&year2={e.year}&month2={e.month}&day2={e.day}&hour2=0&format=csv')
            if not t: return
            out = []
            for r in csv.DictReader(io.StringIO(t)):
                if r['runtime'][11:13] != RUN or not r['txn']: continue
                run, at = dt.datetime.strptime(r['runtime'][:13], '%Y-%m-%d %H'), dt.datetime.strptime(r['ftime'][:13], '%Y-%m-%d %H')
                if at.hour not in (0, 12): continue
                high = at.hour == 0; day = at.date() - dt.timedelta(days=int(high)); ahead = (day - (run.date() - dt.timedelta(days=1))).days
                if 7 <= ahead <= 11 and day < end: out.append(f"{day},{'hi' if high else 'lo'},{ahead},{r['txn']},{r['xnd']}")
            return out
        keep(f'{s}-{y}-forecast.csv', forecast)
print('DONE', flush=True)
