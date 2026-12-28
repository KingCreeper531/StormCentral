"""Are the days labelled rightly? Takes the place of `width.py days` for the second part (RULES.md). No range and no score is computed.
python3 checkdays.py chain <data folder> [2026]    the forecast of day 8, 9, 10 for a date against the day-7 forecast for that date, moved by -1, 0, 1 day; no measurement
python3 checkdays.py near <data folder>            8 airports, days 1 and 2 against what came, and day 7 against day 2; asks for the bulletins of May 6 to November 30, 2026, highs and lows alone"""
import csv, glob, io, os, subprocess, sys, time, numpy as np, pandas as pd
D = pd.Timedelta(days=1); EIGHT = ('BOS', 'MSY', 'SEA', 'FAR', 'ICT', 'DEN', 'SLC', 'IND')
PARTS = (('May 6 to June 17', '2026-05-06', '2026-06-17'), ('June 18 to July 28', '2026-06-18', '2026-07-28'), ('from July 29', '2026-07-29', '2026-12-31'))
def moved(a, b, who):          # a, b: station, day, what, fc; a's day k off
    s = b.set_index(['station', 'what', 'day']).fc; r = []
    for k in (-1, 0, 1): r.append(np.abs(s.reindex(pd.MultiIndex.from_arrays([a.station, a.what, a.day + k * D])).to_numpy() - a.fc.to_numpy()))
    ok = np.isfinite(r).all(0); m = [round(float(x[ok].mean()), 3) for x in r]; print(f'  {who}: {m} of {ok.sum()}', 'right' if ok.sum() and m[1] < min(m[0], m[2]) else 'WRONG'); return bool(ok.sum()) and m[1] < min(m[0], m[2])
def load(folder):
    T = pd.concat([pd.read_csv(f, names=['day', 'what', 'ahead', 'fc', 'sd'], na_values=['None'], parse_dates=['day']).assign(station=os.path.basename(f)[:3]) for f in glob.glob(f'{folder}/*-????-forecast.csv')], ignore_index=True).dropna(subset=['fc']); n = len(T); T = T.drop_duplicates().copy(); print('exact copies left out:', n - len(T))
    T['run'] = T.day - (T.ahead - 1) * D; assert not T.duplicated(['station', 'day', 'what', 'ahead']).any(); return T
mode, folder = sys.argv[1:3]; T = load(folder); good = []
if mode == 'chain':
    parts = PARTS if len(sys.argv) > 3 else [(str(y), f'{y}-01-01', f'{y}-12-31') for y in range(2021, 2026)]
    for n, a, b in parts:
        q = T[T.run.between(a, b)] if len(sys.argv) > 3 else T[T.day.dt.year.eq(int(n))]; print('runs of' if len(sys.argv) > 3 else 'year', n)
        for w in ('hi', 'lo'):
            for h in (8, 9, 10):
                x = q[(q.what == w) & (q.ahead == h)]
                good.append(moved(x, T[T.ahead == 7], f'{w} day {h}') if len(x) else print(f'  {w} day {h}: none in the bulletin') or True)
else:
    N, O = [], []
    for s in EIGHT:
        t = subprocess.run(['curl', '-sSf', '--retry', '3', '--retry-delay', '60', '-m', '280', f'https://mesonet.agron.iastate.edu/cgi-bin/request/mos.py?station=K{s}&model=NBE&year1=2026&month1=5&day1=6&hour1=0&year2=2026&month2=12&day2=1&hour2=0&format=csv'], capture_output=True, text=True, check=True).stdout; time.sleep(1)
        for r in csv.DictReader(io.StringIO(t)):
            if r['runtime'][11:13] != '00' or not r['txn'] or r['ftime'][11:13] not in ('00', '12'): continue
            at = pd.Timestamp(r['ftime']); hi = at.hour == 0; day = at.normalize() - int(hi) * D; ahead = (day - pd.Timestamp(r['runtime']).normalize()).days + 1
            if ahead <= 2 and day < pd.Timestamp('2026-12-01'): N.append((s, day, 'hi' if hi else 'lo', ahead, float(r['txn'])))
        o = pd.read_csv(f'{folder}/{s}-2026-2026-day.csv', names=['day', 'hi', 'lo'], na_values=['M', 'None'], parse_dates=['day']).drop_duplicates('day')
        for w in ('hi', 'lo'): O.append(pd.DataFrame({'station': s, 'day': o.day, 'what': w, 'fc': o[w]}))
    N = pd.DataFrame(N, columns=['station', 'day', 'what', 'ahead', 'fc']).drop_duplicates(); O = pd.concat(O).dropna()
    print('1. days 1 and 2 against what came')
    for s in EIGHT:
        for (w, h), x in N[N.station == s].groupby(['what', 'ahead']): good.append(moved(x, O, f'{s} {w} day {h}'))
    print('2. day 7 against day 2, the 8 airports')
    for n, a, b in PARTS:
        for w in ('hi', 'lo'): x = T[T.station.isin(EIGHT) & (T.ahead == 7) & (T.what == w) & T.run.between(a, b)]; good.append(moved(x, N[N.ahead == 2], f'{n} {w}'))
print('ALL RIGHT' if all(good) else f'NOT ALL RIGHT: {sum(not g for g in good)} of {len(good)} wrong')
