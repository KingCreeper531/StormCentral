"""Do the lines under "What speaks against it" mean anything? Areas with each line: stated chance against what happened (choosing days, chances from years not fitted on).
AD_DATA=... python3 against.py"""
from final import *
names = json.load(open(f"{S}/choose-x/names.json")); M = json.load(open(f"{HERE}/model.json"))["area"]["any"]; rows = []; [reports(y) for y in range(2021, 2025)]
for t, d, p in files("choose"):
    P = np.load(f"{S}/choose-p-final/{t:%Y%m%d%H}.npy"); lab, ars = found_areas(P)
    if not ars: continue
    x = np.load(p); v = lab[land()]; rs = reports_between(t + WINDOW[0], t + WINDOW[1]); f = lambda n: x[:, names.index(n)].astype(float)
    for a, r in enumerate(ars, 1):
        k = v == a; med = lambda n: np.median(f(n)[k]); any_ = 1 / (1 + math.exp(-(r[0] @ np.array(M[:2]) + M[2])))
        rows.append((d, any_, any(lab[round(q[3]), round(q[2])] == a for q in rs), med("mlcin") <= -50, med("mlcape") < 500, med("shear") < 12, med("lcl") >= 1500, (f("ref40_hours")[k] > 0).mean() < .5, (f("seen_max2")[k] >= 50).sum() == 0, t.hour))
R = np.array([r[1:9] for r in rows], float); D = np.array([r[0] for r in rows]); print(len(R), "areas")
for i, n in enumerate(("warm air above (CIN)", "little energy", "little shear", "high cloud bases", "few model storms", "no strong storm on radar"), 2):
    k = R[:, i] > 0; c = by_day(np.c_[R[k, 0], R[k, 1], np.ones(k.sum())], D[k]); lo, hi = interval(c, lambda z: (z[1] - z[0]) / z[2]); print(f"{n:26s} n {k.sum():4d}: said {R[k, 0].mean():.2f} was {R[k, 1].mean():.2f}, difference {R[k, 1].mean() - R[k, 0].mean():+.2f} ({lo:+.2f} to {hi:+.2f}); without it said {R[~k, 0].mean():.2f} was {R[~k, 1].mean():.2f}")
