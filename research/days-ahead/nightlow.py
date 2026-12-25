"""The low of the night (0 to 14 UTC, as the bulletin means it) instead of the calendar day's, at 8 places: python3 nightlow.py <out folder of count.py> <years>"""
import sys, io, subprocess, time, numpy as np, pandas as pd
OUT, YEARS = sys.argv[1], sys.argv[2].split(','); T = pd.read_pickle(f'{OUT}/temps.pkl'); T = T[T.what == 'lo']; N = {}
for s in ('BOS', 'MSY', 'SEA', 'FAR', 'ICT', 'DEN', 'SLC', 'IND'):
    for y in YEARS:
        u = f'https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station={s}&data=tmpf&year1={y}&month1=1&day1=1&year2={int(y)+1}&month2=1&day2=1&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&trace=empty&report_type=3&report_type=4'
        x = pd.read_csv(io.StringIO(subprocess.run(['curl', '-sSf', '--retry', '5', '--retry-all-errors', '--retry-delay', '20', '-m', '280', u], capture_output=True, text=True, check=True).stdout), parse_dates=['valid']); time.sleep(2)
        x = x[(x.valid.dt.hour < 14)].dropna(subset=['tmpf']); g = x.groupby(x.valid.dt.normalize()).tmpf.agg(['min', 'count']); g = g[g['count'] >= 12]['min']; N.update({(s, d): v for d, v in g.items()})
T = T[T.station.isin({k[0] for k in N})].copy(); T['night'] = [N.get(k, np.nan) for k in zip(T.station, T.day)]; T = T.dropna(subset=['night']); T['n'] = (T.fc - T.night).abs()
print(T.groupby('ahead').agg(cases=('n', 'size'), calendar=('e_fc', 'mean'), night=('n', 'mean')).round(2))
