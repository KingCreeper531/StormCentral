"""Added after step 0: who are the wrong marks whose tornado was over, and which marks are right more often?"""
import contextlib
import io

import numpy as np
import pandas as pd

with contextlib.redirect_stdout(io.StringIO()):
    import sort as S
J, C = S.J, S.C
lab = lambda x: np.log(x / (1 - x))
out = []
for n, ((k, i), r) in enumerate(zip(S.M, S.ok)):
    q = S.Q[k]
    t = q[0][i]
    same = [j for j in S.by[k][q[6][i]] if q[0][j] < t]
    x = dict(day=k, i=i, ok=r, group=S.group[n], over=S.when[n] < 0)
    # Any earlier mark: same storm, or its place moved on lies within 15 km now.
    prev = np.inf
    for m0, (kk, j) in enumerate(S.M):
        if kk == k and q[0][j] < t:
            dt = t - q[0][j]
            dy = (q[1][i] - q[1][j]) * J.KM - q[4][j] * dt / 1000
            dx = (q[2][i] - q[2][j]) * J.KM * np.cos(np.radians(q[1][i])) - q[3][j] * dt / 1000
            if dt < 5400 and (q[6][i] == q[6][j] or np.hypot(dx, dy) <= 15) and dt / 60 < prev:
                prev, x["prev_ok"] = dt / 60, S.ok[m0]
    x["since"] = prev
    x["age"] = (t - q[0][same[0]]) / 60 if same else 0
    old = [q[5][j] for j in same if 240 <= t - q[0][j] <= 900]
    x["rise"] = lab(q[5][i]) - lab(np.mean(old)) if old else np.nan
    x["jump"] = lab(q[5][i]) - lab(q[5][same[-1]]) if same else np.nan
    x["over_level"] = lab(q[5][i]) - lab(S.h)
    near = {q[6][j] for j in range(len(q[0])) if 0 <= t - q[0][j] <= 600 and q[6][j] != q[6][i] and q[5][j] > S.h / 2 and np.hypot((q[1][i] - q[1][j]) * J.KM, (q[2][i] - q[2][j]) * J.KM * 0.8) < 40}
    x["neigh"] = len(near)
    x["reach"] = any(S.isright(k, j) for j in S.others(k, i, -30, 30)) or bool((np.hypot(*S.F[n]) <= 20).any())
    out.append(x)
m = pd.DataFrame(out)
w = m[~m.ok]
print("wrong marks that another moment within 30 min on its own path, or a place up to 10 km off, could mend (knowing the future):", int(w.reach.sum()), "of", len(w), "; by group", w.groupby("group").reach.sum().to_dict())
m["repeat"] = np.where(m.since < 90, "repeat", "first")
show = lambda g: print(g.ok.agg(["size", "sum", "mean"]).round(2).to_string(), "\n")
show(m.groupby("repeat"))
show(m[m.repeat == "repeat"].groupby("prev_ok"))
print("tornado over already:", m[m.over].repeat.value_counts().to_dict(), "\n")
show(m[m.repeat == "repeat"].groupby(pd.cut(m.since, [0, 31, 35, 45, 90])))
for c, b in (("rise", [-9, 0, 0.5, 1, 2, 9]), ("jump", [-9, 0.001, 0.3, 1, 9]), ("over_level", [-1, 0.1, 0.3, 0.7, 9]), ("neigh", [-1, 0, 2, 999]), ("age", [-1, 0, 10, 30, 999])):
    show(m.groupby(pd.cut(m[c], b), dropna=False))
