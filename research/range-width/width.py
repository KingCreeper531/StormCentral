"""Ranges for the high and the low 8 to 10 days ahead: one width for all places, or one by region?
python3 width.py loyo <data> <first>-<last>                 each year left out once: does it help at all?
python3 width.py tryout <data> <first>-<last>               would a good range pass the test at all?
python3 width.py make <data> <first>-<last> widths.json     the widths, from all of these years
python3 width.py tryout2 | second <data> ... [widths.json <out folder> <how many may miss>]   the unseen part of 2026
python3 width.py test <data> <first>-<last> widths.json <out folder>   the one test, with a verdict by RULES.md
A range runs from a to b (whole degrees F, what came minus what was said): the narrowest with at least 80 of 100 inside; of equally
narrow ones the one with the most inside, then the most even one. By high/low, day ahead and season (one width), and region.
Score of a day: b - a, plus 10 times what the real value lies outside. Lower is better: it's the usual score for a range of 80%."""
import sys, os, json, glob, numpy as np, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__)); P = pd.read_csv(f'{HERE}/places.csv').set_index('station')
OLD = json.load(open(f'{HERE}/../days-ahead/cuts.json'))['range']      # the one width that held on 2022 and 2024
SEASON = {12: 'winter', 1: 'winter', 2: 'winter', 3: 'spring', 4: 'spring', 5: 'spring', 6: 'summer', 7: 'summer', 8: 'summer', 9: 'fall', 10: 'fall', 11: 'fall'}
ONE, REG = ['what', 'ahead', 'season'], ['what', 'ahead', 'season', 'region']
def load(folder, years):
    out = []
    for s in P.index:
        d = pd.concat([pd.read_csv(f, names=['day', 'hi', 'lo'], na_values=['M', 'None']) for f in glob.glob(f'{folder}/{s}-{years}-day.csv')]).drop_duplicates('day').set_index('day')
        for f in sorted(glob.glob(f'{folder}/{s}-????-forecast.csv')):
            x = pd.read_csv(f, names=['day', 'what', 'ahead', 'fc', 'sd'], na_values=['None']); x = x[x.ahead.between(8, 10)]
            hi = (x.what == 'hi').to_numpy(); x['obs'] = np.where(hi, d.hi.reindex(x.day).to_numpy(), d.lo.reindex(x.day).to_numpy()); x['station'] = s; out.append(x)
    T = pd.concat(out, ignore_index=True).dropna(subset=['fc', 'obs']); T['miss'] = (T.obs - T.fc).round().astype(int)
    n = len(T); T = T[T.miss.abs() <= 60].copy(); print('faults over 60 degrees left out:', n - len(T))
    m = T.day.str[5:7].astype(int); T['season'] = m.map(SEASON); T['year'] = T.day.str[:4].astype(int); T['region'] = T.station.map(P.region)
    T['block'] = (pd.to_datetime(T.day) - pd.Timestamp('2021-01-01')).dt.days // 10
    return T.drop(columns=['fc', 'obs', 'sd'])
def narrow(m):
    lo, n = m.min(), len(m); c = np.concatenate([[0], np.cumsum(np.bincount(m - lo))]); best = None
    for w in range(len(c)):
        k = c[min(w + 1, len(c) - 1):] - c[:len(c) - min(w + 1, len(c) - 1)] if w + 1 < len(c) else c[-1:]
        if k.max() >= .8 * n:
            a = np.flatnonzero(k == k.max()) + lo; a = min(a, key=lambda v: abs(2 * v + w)); return [int(a), int(a + w)]
def make(T):
    return {'one': {' '.join(map(str, k)): narrow(g.miss.to_numpy()) for k, g in T.groupby(ONE)}, 'region': {' '.join(map(str, k)): narrow(g.miss.to_numpy()) for k, g in T.groupby(REG)}}
def put(T, W):
    k1 = T.what + ' ' + T.ahead.astype(str) + ' ' + T.season; k2 = k1 + ' ' + T.region
    for n, k, w in (('one', k1, W['one']), ('region', k2, W['region']), ('old', k1, OLD)):
        a, b = k.map(lambda x: w[x][0]).to_numpy(), k.map(lambda x: w[x][1]).to_numpy(); m = T.miss.to_numpy()
        T['in_' + n] = (m >= a) & (m <= b); T['s_' + n] = b - a + 10 * (np.maximum(a - m, 0) + np.maximum(m - b, 0)); T['w_' + n] = b - a
    return T
def diff(T, a, b, seed=20261225):
    g = T.groupby('block').agg(a=('s_' + a, 'sum'), b=('s_' + b, 'sum'), n=('s_' + a, 'size')).to_numpy(float); i = np.random.default_rng(seed).integers(0, len(g), (2000, len(g))); x = g[i].sum(1); r = (x[:, 0] - x[:, 1]) / x[:, 2]
    return (g[:, 0].sum() - g[:, 1].sum()) / g[:, 2].sum(), *np.percentile(r, [2.5, 97.5])
def show(T):
    print('mean score   ', {n: round(float(T['s_' + n].mean()), 3) for n in ('region', 'one', 'old')}, '| mean width', {n: round(float(T['w_' + n].mean()), 2) for n in ('region', 'one', 'old')})
    for n in ('one', 'old'): print(f'by region minus {n}: %.3f (%.3f to %.3f)' % diff(T, 'region', n))
    for c in ('region', 'season'): print((100 * T.groupby(['what', c])[['in_region', 'in_one', 'in_old']].mean()).round(1).T.to_string())
if __name__ == '__main__':
    mode, folder, years = sys.argv[1:4]; T = load(folder, years); print('cases', len(T), 'places', T.station.nunique())
    if mode == 'loyo':
        R = []
        for y in sorted(T.year.unique()):
            x = put(T[T.year == y].copy(), make(T[T.year != y])); R.append(x); print(y, 'by region minus one: %.3f (%.3f to %.3f)' % diff(x, 'region', 'one'))
        R = pd.concat(R); show(R); R.to_pickle(f'{folder}/../loyo.pkl')
    if mode == 'tryout':   # would a good range pass the test at all? Each year as if it were the test: widths from the other four, January to November
        for y in sorted(T.year.unique()):
            x = put(T[(T.year == y) & (T.day.str[5:7] != '12')].copy(), make(T[T.year != y]))
            c = {f'{w} {k}': g.in_region.mean() for q in ('region', 'season') for (w, k), g in x.groupby(['what', q])}; b = {n: round(100 * float(v), 1) for n, v in c.items() if v < .75 or v > .85}
            print(y, len(c), 'numbers, missed', len(b), b, '| minus one %.3f (%.3f to %.3f)' % diff(x, 'region', 'one'), '| minus old %.3f (%.3f to %.3f)' % diff(x, 'region', 'old'), '| all:', {n: round(100 * float(v), 1) for n, v in c.items()})
    if mode in ('tryout2', 'second'):      # the unseen part: days from May 14 to November 30, RULES.md "The second part"
        def verdict(x, allowed):
            c = {f'{w} {k}': (g.in_region.mean(), len(g)) for q in ('region', 'season') for (w, k), g in x.groupby(['what', q]) if k not in ('spring', 'winter')}
            bad = {n: (round(100 * float(v), 1), 'too narrow' if v < .75 else 'too wide') for n, (v, _) in c.items() if v < .75 or v > .85}
            return c, bad, len(c) == 14 and len(bad) <= allowed
        T = T[T.day.str[5:].between('05-14', '11-30')].copy()
        if mode == 'tryout2':
            full = load(folder, years); miss = {}
            for y in sorted(T.year.unique()):
                x = put(T[T.year == y].copy(), make(full[full.year != y])); c, bad, _ = verdict(x, 0); miss[int(y)] = len(bad)
                print(y, len(c), 'numbers, missed', len(bad), bad, '| minus one %.3f (%.3f to %.3f)' % diff(x, 'region', 'one'), '| minus old %.3f (%.3f to %.3f)' % diff(x, 'region', 'old'))
            print('years that hold, by how many may miss:', {k: sum(v <= k for v in miss.values()) for k in range(4)})
        else:
            W, out, allowed = json.load(open(sys.argv[4])), sys.argv[5], int(sys.argv[6]); os.makedirs(out, exist_ok=True); T = put(T, W); show(T)
            print('cases by day ahead', T.groupby(['what', 'ahead']).size().to_dict(), '| days', T.day.min(), 'to', T.day.max())
            c, bad, fits = verdict(T, allowed); print(f'\n1. IT FITS: 75 to 85 of 100 inside, 5 regions, summer and fall, high and low; {allowed} of 14 may miss.')
            for n, (v, k) in c.items(): print(f'   {n}: {100 * v:.1f} of {k}')
            for (w, k), g in T[T.season == 'spring'].groupby(['what', 'season']): print(f'   (shown only) {w} {k}: {100 * g.in_region.mean():.1f} of {len(g)}')
            print('   missed:', bad or 'none', '->', 'HOLDS' if fits else 'DOES NOT HOLD'); better = True
            print('2. IT IS BETTER than both one widths; whole 95% range below 0.')
            for n in ('one', 'old'):
                d = diff(T, 'region', n); ok = d[2] < 0; better &= ok; print(f'   minus {n}: {d[0]:.3f} ({d[1]:.3f} to {d[2]:.3f}) ->', 'HOLDS' if ok else 'DOES NOT HOLD')
            run = pd.to_datetime(T.day) - pd.to_timedelta(T.ahead - 1, unit='D'); now = T[run >= '2026-07-29']; print("3. ON TODAY'S VERSION (runs from July 29 on),", len(now), 'cases: ahead of both in the middle value.')
            for n in ('one', 'old'):
                d = diff(now, 'region', n); ok = d[0] < 0; better &= ok; print(f'   minus {n}: {d[0]:.3f} ({d[1]:.3f} to {d[2]:.3f}) ->', 'HOLDS' if ok else 'DOES NOT HOLD')
            print('ANSWER:', 'ranges by region' if fits and better else 'the one width stays')
            T.assign(now=run >= '2026-07-29').groupby(['what', 'ahead', 'season', 'region'])[['in_region', 'in_one', 'in_old', 'w_region', 'w_one', 's_region', 's_one', 's_old']].mean().join(T.groupby(['what', 'ahead', 'season', 'region']).size().rename('n')).round(3).to_csv(f'{out}/cells.csv')
    if mode == 'make': json.dump(make(T), open(sys.argv[4], 'w'), indent=0)
    if mode == 'days':      # are the days right? What came, moved by a day either way, has to fit worse on day 8
        for w, at in (('hi', int(os.environ.get('HIGHS_ON', 8))), ('lo', 8)):
            r = []
            for k in (-1, 0, 1):
                e = []
                for s in P.index:
                    d = pd.read_csv(f'{folder}/{s}-{years}-day.csv', names=['day', 'hi', 'lo'], na_values=['M', 'None'], parse_dates=['day']).drop_duplicates('day').set_index('day')[w]
                    for f in glob.glob(f'{folder}/{s}-????-forecast.csv'):
                        x = pd.read_csv(f, names=['day', 'what', 'ahead', 'fc', 'sd'], na_values=['None'], parse_dates=['day']); x = x[(x.what == w) & (x.ahead == at)]
                        e.append(np.abs(d.reindex(x.day + pd.Timedelta(days=k)).to_numpy() - x.fc.to_numpy()))
                r.append(round(float(np.nanmean(np.concatenate(e))), 2))
            print(w, 'day', at, 'what came moved by -1, 0, 1 day:', r, 'RIGHT' if r[1] == min(r) else 'WRONG: stop')
    if mode == 'test':
        W, out = json.load(open(sys.argv[4])), sys.argv[5]; os.makedirs(out, exist_ok=True); T = put(T, W); show(T)
        cells = [(f'{w} {c} {k}', g.in_region.mean(), len(g)) for c in ('region', 'season') for (w, k), g in T.groupby(['what', c])]
        bad = [(n, round(100 * v, 1), 'too narrow' if v < .75 else 'too wide') for n, v, _ in cells if v < .75 or v > .85]
        print('\n1. IT FITS: 75 to 85 of 100 inside, for each region and each season, high and low; of the', len(cells), 'may miss, up to three of them.')
        for n, v, k in cells: print(f'   {n}: {100 * v:.1f} of {k}')
        fits = len(cells) == 18 and len(bad) <= 3; print('   missed:', bad or 'none', '->', 'HOLDS' if fits else 'DOES NOT HOLD')
        print('2. IT IS BETTER than the one width, both the one made the same way and the one that held before; whole 95% range below 0.')
        better = True
        for n in ('one', 'old'):
            d = diff(T, 'region', n); ok = d[2] < 0; better &= ok; print(f'   minus {n}: {d[0]:.3f} ({d[1]:.3f} to {d[2]:.3f}) ->', 'HOLDS' if ok else 'DOES NOT HOLD')
        print('ANSWER:', 'ranges by region' if fits and better else 'the one width stays')
        T.groupby(['what', 'ahead', 'season', 'region'])[['in_region', 'in_one', 'in_old', 'w_region', 'w_one', 's_region', 's_one', 's_old']].mean().join(T.groupby(['what', 'ahead', 'season', 'region']).size().rename('n')).round(3).to_csv(f'{out}/cells.csv')
