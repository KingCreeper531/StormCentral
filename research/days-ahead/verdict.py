"""Yes or no by RULES.md, written before the closed years were opened: python3 verdict.py <out folder of count.py for 2022,2024>
Both closed years together decide; each is shown by itself. No other question is asked."""
import sys, json, pandas as pd
D = sys.argv[1]; A = json.load(open(f'{D}/answers.json'))['answers']; yes = lambda x: 'HOLDS' if x else 'DOES NOT HOLD'
print('1. The last day clearly better than the usual (the open years\' day, or the one beside it). count.py stops at day 10, so a low of 11 can\'t come out.')
for w, d in (('hi', 9), ('lo', 10), ('rain', 8)):
    got = A[f'{w} all']['clearly']; print(f'   {w}: open {d}, closed {got}: {yes(abs(got - d) <= 1)}   | by year:', {k: v['clearly'] for k, v in A.items() if k[:len(w)] == w and k.split()[-1].isdigit()}, '| still better until', A[f'{w} all']['still'])
P = pd.read_csv(f'{D}/places.csv').set_index('station').clearly; mid = P.median()
print(f'2. Places: the middle one has day {mid:g}. Told only if 2 days or more from it, on the same side.')
for s, side in (('SAN', -1), ('SFO', -1), ('LAX', -1), ('BRO', 1), ('MSY', 1), ('ABI', 1)): print(f'   {s}: day {P[s]}{" or more" if P[s] == 11 else ""}: {"TOLD" if side * (P[s] - mid) >= 2 else "NOT TOLD"}')
I = pd.read_csv(f'{D}/inside.csv'); I = I[I.season == 'all']
print('3. The ranges: 75 to 85 of 100 inside on each day ahead; one day may miss for the high, one for the low.')
for w, g in I.groupby('what'):
    out = g[(g['mean'] < .75) | (g['mean'] > .85)]
    print(f'   {w}: {g["mean"].min():.3f} to {g["mean"].max():.3f}; missed: {[(int(x.ahead), x.mean, "too narrow" if x.mean < .75 else "too wide") for x in out.rename(columns={"mean": "m"}).assign(mean=out["mean"]).itertuples()]}: {yes(len(out) <= 1)}')
S = pd.read_csv(f'{D}/spread.csv')
print('4. The spread: the miss in its highest third at least 1.25 times that in its lowest, the whole range above 1.')
for x in S.itertuples(): print(f'   {x.what} {x.ahead}: {x.times:.2f} ({x.lo:.2f} to {x.hi:.2f}): {yes(x.times >= 1.25 and x.lo > 1)}')
