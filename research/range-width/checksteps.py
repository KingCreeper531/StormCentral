"""Has every bulletin all its steps for highs and lows, 12 hours apart? Times only, no temperature is kept: python3 checksteps.py   (runs of 00 UTC, May 6 to November 30, 2026, 8 airports)"""
import collections, csv, datetime as dt, io, subprocess, time
R = collections.defaultdict(lambda: collections.defaultdict(set))
for s in ('BOS', 'MSY', 'SEA', 'FAR', 'ICT', 'DEN', 'SLC', 'IND'):
    t = subprocess.run(['curl', '-sSf', '--retry', '3', '--retry-delay', '60', '-m', '280', f'https://mesonet.agron.iastate.edu/cgi-bin/request/mos.py?station=K{s}&model=NBE&year1=2026&month1=5&day1=6&hour1=0&year2=2026&month2=12&day2=1&hour2=0&format=csv'], capture_output=True, text=True, check=True).stdout
    for r in csv.DictReader(io.StringIO(t)):
        if r['runtime'][11:13] == '00' and r['txn']:
            a, b = (dt.datetime.fromisoformat(r[k]) for k in ('runtime', 'ftime')); R[a.date()][s].add(int((b - a).total_seconds() // 3600))
    time.sleep(1)
full = set(range(24, 265, 12)); PARTS = (('May 6 to June 17', '2026-05-06', '2026-06-17'), ('June 18 to July 28', '2026-06-18', '2026-07-28'), ('from July 29', '2026-07-29', '2026-11-30'))
for n, a, b in PARTS:
    a, b = dt.date.fromisoformat(a), dt.date.fromisoformat(b); days = [a + dt.timedelta(i) for i in range((b - a).days + 1)]; c = collections.Counter(); odd = {}
    for d in days:
        if d not in R: c['no run in the archive'] += 1; odd[str(d)] = 'no run'; continue
        miss = {s: tuple(sorted(full ^ R[d].get(s, set()))) for s in ('BOS', 'MSY', 'SEA', 'FAR', 'ICT', 'DEN', 'SLC', 'IND')}; k = set(miss.values())
        if k == {()}: c['all 21 steps at all 8'] += 1
        elif len(k) == 1: c[f'the same steps missing at all 8: {next(iter(k))}'] += 1
        else: c['different between airports'] += 1; odd[str(d)] = miss
    print(n, len(days), 'days:', dict(c), odd if len(odd) < 12 else f'{len(odd)} odd')
