"""Whether the chance for one place (a square: a report within 40 km) means what it says, inside the drawn areas.
The raw number is too sure when it's high, so the text says a corrected one: logit = a * logit(raw) + b.
AD_DATA=... python3 places.py choose|proof"""
import sys
from final import *
f = sys.argv[1]; P, Y = [], []
for t, _, _ in files(f):
    p = np.load(f"{S}/{f}-p-final/{t:%Y%m%d%H}.npy"); lab, n = areas(grid(p[:, 0]) >= CUT)
    if n: k = lab[land()] > 0; P.append(p[k, 0]); Y.append(target(t)[k])
P, Y = np.concatenate(P), np.concatenate(Y); M = json.load(open(f"{HERE}/place.json")) if f == "proof" else None; logit = np.log(P / (1 - P))
if M is None:
    m = LogisticRegression(C=1e6).fit(logit[:, None], Y); M = {"a": round(float(m.coef_[0, 0]), 4), "b": round(float(m.intercept_[0]), 4)}; json.dump(M, open(f"{HERE}/place.json", "w")); print(M)
P = 1 / (1 + np.exp(-(M["a"] * logit + M["b"]))); print(f"{len(P)} squares in areas; said {P.mean():.2f}, was {Y.mean():.2f}")
for lo, hi in ((0, .2), (.2, .3), (.3, .4), (.4, .5), (.5, .6), (.6, .7), (.7, .8), (.8, 1)):
    k = (P >= lo) & (P < hi)
    if k.sum() > 200: print(f"said {P[k].mean():.2f} was {Y[k].mean():.2f} (n {k.sum()})", end="; ")
print()
