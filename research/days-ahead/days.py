"""Before the count: are the days right? python3 days.py <data folder> <out folder of count.py> <years>. What came is moved; the right place must have the smallest miss on the first day ahead."""
import sys, os, numpy as np, pandas as pd
DATA, OUT, YEARS = sys.argv[1], sys.argv[2], [int(y) for y in sys.argv[3].split(',')]
T = pd.read_pickle(f'{OUT}/temps.pkl'); D = pd.Timedelta(days=1)
O = pd.concat([pd.read_csv(f'{DATA}/{s}-{y}-day.csv', names=['day', 'hi', 'lo'], parse_dates=['day'], na_values=['M', 'None']).assign(station=s) for s in T.station.unique() for y in YEARS if os.path.exists(f'{DATA}/{s}-{y}-day.csv')]).drop_duplicates(['station', 'day']).set_index(['station', 'day'])
def moved(g, w, k): return O[w].reindex(pd.MultiIndex.from_arrays([g.station, g.day + k * D])).to_numpy()
wrong = []
for w, a in (('hi', 1), ('lo', 2)):
    g = T[(T.what == w) & (T.ahead == a)].copy()
    for k in (-1, 0, 1): g[k] = np.abs(g.fc - moved(g, w, k))
    g = g.dropna(subset=[-1, 0, 1]); m = g.groupby('station')[[-1, 0, 1]].mean(); bad = m[m.idxmin(axis=1) != 0]
    print(w, 'all places, moved by -1, 0, 1 day:', g[[-1, 0, 1]].mean().round(2).tolist(), '| places where another is better:', len(bad)); print(bad.round(2).to_string() if len(bad) else '')
    if w == 'hi': wrong += list(bad.index)
W = pd.read_pickle(f'{OUT}/rain.pkl'); H = {}
for s in W.station.unique():
    r = pd.concat([pd.read_csv(f'{DATA}/{s}-{y}-rain.csv', names=['t', 'in'], na_values=['M', 'None']) for y in YEARS if os.path.exists(f'{DATA}/{s}-{y}-rain.csv')]).drop_duplicates('t')
    H[s] = pd.Series(r['in'].to_numpy(), index=pd.to_datetime(r.t, format='%Y-%m-%d %H'))
res = {}
for k in (-12, -2, -1, 0, 1, 2, 12):
    b = []
    for s, g in W[W.ahead <= 2].groupby('station'):
        x = H[s]; q = x.groupby((x.index + pd.Timedelta(hours=k)).floor('12h') + pd.Timedelta(hours=12)).agg(['sum', 'count']); q = (q[q['count'] == 12]['sum'] >= .0099).astype(float)
        end = g.day + pd.to_timedelta(np.where(g.what == 'hi', 24, 12), unit='h'); b.append(((g.p - q.reindex(end).to_numpy()) ** 2).dropna())
    res[k] = round(float(pd.concat(b).mean()), 4)
print('rain, Brier score days 1 and 2 with the hours moved by:', res); print('places with a wrong day for the high:', wrong or 'none')
