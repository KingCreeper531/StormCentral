"""Counts by RULES.md. python3 count.py <data folder> <out folder> <years to ask>   Needs numpy, pandas."""
import sys, os, json, datetime as dt
import numpy as np, pandas as pd
DATA, OUT = sys.argv[1], sys.argv[2]
YEARS = [int(y) for y in sys.argv[3].split(',')]
OPEN = [2021, 2023, 2025]
HERE = os.path.dirname(os.path.abspath(__file__)); P = pd.read_csv(f'{HERE}/places.csv')
os.makedirs(OUT, exist_ok=True)
SEASON = {12: 'winter', 1: 'winter', 2: 'winter', 3: 'spring', 4: 'spring', 5: 'spring', 6: 'summer', 7: 'summer', 8: 'summer', 9: 'fall', 10: 'fall', 11: 'fall'}
def usual(s):
    d = pd.read_csv(f'{DATA}/{s}-usual.csv', names=['day', 'hi', 'lo'], parse_dates=['day'], na_values=['M', 'None'])
    d['n'] = np.minimum(d.day.dt.dayofyear, 365); g = d.groupby('n')[['hi', 'lo']].agg(['sum', 'count']).reindex(range(1, 366)).fillna(0)
    k = np.ones(31); w = lambda x: np.convolve(np.concatenate([x[-15:], x, x[:15]]), k, 'valid')
    return {v: w(g[v]['sum'].to_numpy()) / np.maximum(w(g[v]['count'].to_numpy()), 1) for v in ('hi', 'lo')}
def rain12(s, y):
    r = pd.read_csv(f'{DATA}/{s}-{y}-rain.csv', names=['t', 'in'], na_values=['M', 'None'])
    t = pd.to_datetime(r.t, format='%Y-%m-%d %H'); r['end'] = t.dt.floor('12h') + pd.Timedelta(hours=12)
    g = r.groupby('end')['in'].agg(['sum', 'count']); g = g[g['count'] >= 11]
    return (g['sum'] >= 0.0099).astype(float)   # 0.0001 is a trace
rows, wet, left = [], [], {}
for p in P.itertuples():
    s = p.station
    if not os.path.exists(f'{DATA}/{s}-usual.csv'): left[s] = 'no usual'; continue
    U = usual(s); R = {}
    for y in sorted(set(OPEN) | set(YEARS)):
        if os.path.exists(f'{DATA}/{s}-{y}-rain.csv'): R[y] = rain12(s, y)
    for y in YEARS:
        try:
            f = pd.read_csv(f'{DATA}/{s}-{y}-forecast.csv', names=['run', 'at', 'txn', 'sd', 'p'], na_values=['None'])
            o = pd.read_csv(f'{DATA}/{s}-{y}-day.csv', names=['day', 'hi', 'lo'], parse_dates=['day'], na_values=['M', 'None']).set_index('day')
        except FileNotFoundError: left[f'{s} {y}'] = 'no file'; continue
        if o.hi.notna().sum() < 200: left[f'{s} {y}'] = f'{int(o.hi.notna().sum())} days'; continue
        run, at = pd.to_datetime(f.run, format='%Y-%m-%d %H'), pd.to_datetime(f['at'], format='%Y-%m-%d %H')
        made = run.dt.normalize() - pd.Timedelta(days=1)                     # the local day on whose evening it's made
        high = at.dt.hour == 0; day = at.dt.normalize() - pd.to_timedelta(high.astype(int), unit='D')
        t = pd.DataFrame({'station': s, 'region': p.region, 'day': day, 'ahead': (day - made).dt.days, 'what': np.where(high, 'hi', 'lo'), 'fc': f.txn, 'sd': f.sd, 'p': f.p, 'end': at, 'made': made})
        t = t[(t.day.dt.year == y) & at.dt.hour.isin([0, 12])]
        n = np.minimum(t.day.dt.dayofyear, 365).to_numpy() - 1; hi = (t.what == 'hi').to_numpy()
        look = lambda d: np.where(hi, o.hi.reindex(d).to_numpy(), o.lo.reindex(d).to_numpy())
        t['obs'] = look(t.day); t['same'] = look(t.made); t['usual'] = np.where(hi, U['hi'][n], U['lo'][n])
        rows.append(t.drop(columns=['p', 'end', 'made']))
        if y in R:
            q = t[['station', 'region', 'day', 'ahead', 'what', 'p', 'end', 'made']].copy(); q['wet'] = R[y].reindex(q.end).to_numpy()
            q['same'] = R[y].reindex(q.made + pd.to_timedelta(np.where(hi, 24, 12), unit='h')).to_numpy()
            other = pd.concat([R[z] for z in OPEN if z != y and z in R]) if any(z != y and z in R for z in OPEN) else pd.Series(dtype=float)
            u = np.full((2, 366), np.nan)
            for h in (0, 1):
                x = other[other.index.hour == (0 if h else 12)]; e = np.minimum((x.index - pd.Timedelta(hours=1)).dayofyear, 365).to_numpy(); v = x.to_numpy()
                for k in range(1, 366):
                    m = np.abs((e - k + 182) % 365 - 182) <= 30
                    if m.sum() >= 40: u[h, k] = v[m].mean()
            q['usual'] = u[hi.astype(int), n + 1]
            wet.append(q.drop(columns=['end', 'made']))
T = pd.concat(rows, ignore_index=True); W = pd.concat(wet, ignore_index=True)
bad = (T.fc - T.usual).abs().gt(60) | (T.obs - T.usual).abs().gt(60); left['faults'] = int(bad.sum())
T = T[~bad].dropna(subset=['fc', 'obs', 'usual', 'same']); W = W.dropna(subset=['p', 'wet', 'usual', 'same']); W['p'] /= 100
for d in (T, W): d['season'] = d.day.dt.month.map(SEASON); d['year'] = d.day.dt.year; d['block'] = (d.day - pd.Timestamp('2021-01-01')).dt.days // 10
for c in ('fc', 'usual', 'same'): T['e_' + c] = (T[c] - T.obs).abs(); 
for c in ('p', 'usual', 'same'): W['b_' + c] = (W[c] - W.wet) ** 2
T['miss'] = T.obs - T.fc
T.to_pickle(f'{OUT}/temps.pkl'); W.to_pickle(f'{OUT}/rain.pkl')
rng = np.random.default_rng(20261225)
def gain(d, a, b):
    g = d.groupby('block')[[a, b]].sum().to_numpy(); i = rng.integers(0, len(g), (1000, len(g))); x = g[i].sum(1); r = 1 - x[:, 0] / x[:, 1]
    return 1 - g[:, 0].sum() / g[:, 1].sum(), *np.percentile(r, [2.5, 97.5])
def temps(d, **key):
    out = []
    for (w, a), g in d.groupby(['what', 'ahead']):
        G, S = gain(g, 'e_fc', 'e_usual'), gain(g, 'e_fc', 'e_same')
        out.append({**key, 'what': w, 'ahead': a, 'n': len(g), 'miss': g.e_fc.mean(), 'usual': g.e_usual.mean(), 'same': g.e_same.mean(), 'in3': (g.e_fc <= 3).mean(), 'in5': (g.e_fc <= 5).mean(), 'usual_in5': (g.e_usual <= 5).mean(), 'bias': (g.fc - g.obs).mean(), 'gain': G[0], 'lo': G[1], 'hi': G[2], 'gain_same': S[0], 'p10': g.miss.quantile(.1), 'p90': g.miss.quantile(.9)})
    return out
def rains(d, **key):
    out = []
    for a, g in d.groupby('ahead'):
        G = gain(g, 'b_p', 'b_usual'); out.append({**key, 'ahead': a, 'n': len(g), 'brier': g.b_p.mean(), 'usual': g.b_usual.mean(), 'same': g.b_same.mean(), 'gain': G[0], 'lo': G[1], 'hi': G[2], 'said': g.p.mean(), 'came': g.wet.mean()})
    return out
t = temps(T, by='all', of='all'); r = rains(W, by='all', of='all')
for by in ('season', 'region', 'year'):
    for k, g in T.groupby(by): t += temps(g, by=by, of=k)
    for k, g in W.groupby(by): r += rains(g, by=by, of=k)
t = pd.DataFrame(t); r = pd.DataFrame(r); t.round(4).to_csv(f'{OUT}/temps.csv', index=False); r.round(4).to_csv(f'{OUT}/rain.csv', index=False)
W['said'] = pd.cut(W.p, [-.001, .045, .145, .245, .345, .445, .545, .645, .745, .845, .945, 1.0], labels=['0-4', '5-14', '15-24', '25-34', '35-44', '45-54', '55-64', '65-74', '75-84', '85-94', '95-100'])
W.groupby(['ahead', 'said'], observed=True).wet.agg(['size', 'mean']).round(3).to_csv(f'{OUT}/says.csv')
def last(d, need):
    n = 0
    for x in d.sort_values('ahead').itertuples():
        if x.gain >= need and x.lo > need / 2 and x.ahead <= 10: n = x.ahead
        else: break
    return n
def lastover(d):
    n = 0
    for x in d.sort_values('ahead').itertuples():
        if x.lo > 0: n = x.ahead
        else: break
    return n
ans = {}
for (by, of, w), g in t.groupby(['by', 'of', 'what']): ans[f'{w} {of}'] = {'clearly': last(g, .20), 'still': lastover(g)}
for (by, of), g in r.groupby(['by', 'of']): ans[f'rain {of}'] = {'clearly': last(g, .10), 'still': lastover(g)}
pl = []
for s, g in T[T.what == 'hi'].groupby('station'):
    x = pd.DataFrame([{'ahead': a, 'gain': (z := gain(q, 'e_fc', 'e_usual'))[0], 'lo': z[1], 'miss': q.e_fc.mean(), 'usual': q.e_usual.mean()} for a, q in g.groupby('ahead')])
    pl.append({'station': s, 'region': g.region.iloc[0], 'clearly': last(x, .20), 'miss1': x.miss[0], 'miss5': x.miss[4], 'miss10': x.miss[9], 'usual': x.usual.mean(), 'gain7': x.gain[6]})
pl = pd.DataFrame(pl).sort_values(['clearly', 'gain7']); pl.round(2).to_csv(f'{OUT}/places.csv', index=False)
sp = []
for (w, a), g in T.dropna(subset=['sd']).groupby(['what', 'ahead']):
    q = g.sd.rank(pct=True, method='average'); sp.append({'what': w, 'ahead': a, 'low third miss': g.e_fc[q <= 1/3].mean(), 'high third miss': g.e_fc[q > 2/3].mean(), 'low in5': (g.e_fc[q <= 1/3] <= 5).mean(), 'high in5': (g.e_fc[q > 2/3] <= 5).mean()})
pd.DataFrame(sp).round(3).to_csv(f'{OUT}/spread.csv', index=False)
json.dump({'answers': ans, 'left out': left, 'temps': len(T), 'rain': len(W), 'places': int(T.station.nunique())}, open(f'{OUT}/answers.json', 'w'), indent=1)
pd.set_option('display.width', 220); print(t[t.by == 'all'].round(3).to_string(index=False)); print(r[r.by == 'all'].round(3).to_string(index=False)); print(json.dumps(ans)); print(pl.head(5).to_string(), pl.tail(5).to_string()); print(left)
