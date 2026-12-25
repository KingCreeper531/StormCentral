"""Made-up weather whose answer is known: the forecast's error grows by a set step a day, the usual's is fixed."""
import json, os, subprocess, sys, tempfile
import numpy as np, pandas as pd
H = os.path.dirname(os.path.abspath(__file__)); rng = np.random.default_rng(1)
with tempfile.TemporaryDirectory() as D:
    for s in pd.read_csv(f'{H}/places.csv').station[:6]:
        days = pd.date_range('1991-01-01', '2020-12-31'); c = lambda d: 60 + 20 * np.sin((np.asarray(d.dayofyear) - 110) / 365 * 6.283)
        pd.DataFrame({'d': days.strftime('%Y-%m-%d'), 'hi': c(days) + rng.normal(0, 10, len(days)), 'lo': c(days) - 20 + rng.normal(0, 10, len(days))}).to_csv(f'{D}/{s}-usual.csv', index=False, header=False)
        h = pd.date_range('2011-01-01', '2020-12-31 23:00', freq='h'); w = np.repeat(rng.random(len(h) // 12) < .5, 12)
        if s == 'BOS': w[:24 * 700] = False      # a broken gauge for almost two years
        pd.DataFrame({'t': h.strftime('%Y-%m-%d %H'), 'in': np.where(w, .01, 0)}).to_csv(f'{D}/{s}-usualrain.csv', index=False, header=False)
        for y in (2021, 2023, 2025):
            d = pd.date_range(f'{y}-01-01', f'{y}-12-31'); hi, lo = c(d) + rng.normal(0, 10, len(d)), c(d) - 20 + rng.normal(0, 10, len(d))
            pd.DataFrame({'d': d.strftime('%Y-%m-%d'), 'hi': hi, 'lo': lo}).to_csv(f'{D}/{s}-{y}-day.csv', index=False, header=False)
            h = pd.date_range(f'{y}-01-01', f'{y}-12-31 23:00', freq='h'); chance = np.repeat(rng.choice([.1, .5, .9], len(h) // 12), 12); wet = np.repeat(rng.random(len(h) // 12), 12) < chance
            pd.DataFrame({'t': h.strftime('%Y-%m-%d %H'), 'in': np.where(wet, .01, .0001)}).to_csv(f'{D}/{s}-{y}-rain.csv', index=False, header=False)
            P = dict(zip(h[::12] + pd.Timedelta(hours=12), chance[::12])); out = []
            for run in pd.date_range(f'{y}-01-02 01:00', f'{y}-12-31 01:00'):
                for k in range(21):
                    at = run.normalize() + pd.Timedelta(hours=24 + 12 * k)
                    if at > pd.Timestamp(f'{y+1}-01-01'): continue
                    high = at.hour == 0; day = at.normalize() - pd.Timedelta(days=int(high)); a = (day - run.normalize()).days + 1; i = day.dayofyear - 1
                    if i >= len(d): continue
                    out.append([run.strftime('%Y-%m-%d %H'), at.strftime('%Y-%m-%d %H'), (hi if high else lo)[i] + rng.normal(0, a), a, 100 * P.get(at, .1)])
            pd.DataFrame(out).to_csv(f'{D}/{s}-{y}-forecast.csv', index=False, header=False)
    subprocess.run([sys.executable, f'{H}/count.py', D, f'{D}/out', '2021,2023,2025'], check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'CUTS': f'{D}/cuts.json'})
    t = pd.read_csv(f'{D}/out/temps.csv'); t = t[(t.by == 'all')].set_index(['what', 'ahead']); r = pd.read_csv(f'{D}/out/rain.csv'); r = r[r.by == 'all'].set_index('ahead'); J = json.load(open(f'{D}/out/answers.json')); a = J['answers']; i = pd.read_csv(f'{D}/out/inside.csv')
    assert J['left out']['BOS rain years'] >= 1 and J['left out']['PWM rain years'] == 0, J['left out']
    assert i[i.season == 'all']['mean'].between(.77, .82).all()
    for w in ('hi', 'lo'):
        for k in range(1 if w == 'hi' else 2, 11): assert abs(t.miss[w, k] - .798 * k) < .06 * k, (w, k, t.miss[w, k])
        assert abs(t.usual[w, 5] - 7.98) < .4 and abs(t['same'][w, 5] - 11.3) < .6
    # The gain is 1 - k/10: 20% until day 8, within the drawing's luck.
    assert a['hi all']['clearly'] in (7, 8), a['hi all']
    assert abs(r.brier[3] - (.09 * 2 + .25) / 3) < .01 and abs(r.usual[3] - .25) < .01, (r.brier[3], r.usual[3])
    s = pd.read_csv(f'{D}/out/says.csv').set_index(['ahead', 'said'])['mean']; assert abs(s[5, '45-54'] - .5) < .04 and abs(s[5, '85-94'] - .9) < .03
print('the count finds what was put in')
