"""Step 0: the wrong marks of today's rule on the choosing days, sorted (ROUNDS.md)."""
import numpy as np

import common as C

J = C.J
ds = C.days()
d = J.at_tornado(C.rows(ds))
tor = C.tornadoes(ds)
Q, P = {}, {}
for day, g in d.groupby("day"):
    Q[day], P[day] = J.table(g), J.path(tor[day])


def begun(h):
    return [(day, i) for day, q in Q.items() for i in J.marks(q, h) if C.inside(day, q[0][i])]


h = C.level_for(lambda h: len(begun(h)), C.A_DAY * len(ds))
M = begun(h)


def off(day, t, lat, lon, e, n, lo, hi):
    """Every tornado minute between t+lo and t+hi: seconds, km ahead east and north of the moved place."""
    pt, pla, plo, pid = P[day]
    a, b = np.searchsorted(pt, t + lo), np.searchsorted(pt, t + hi, side="right")
    s = pt[a:b] - t
    y = (pla[a:b] - lat) * J.KM - n * s / 1000
    x = (plo[a:b] - lon) * J.KM * np.cos(np.radians(lat)) - e * s / 1000
    return s, x, y


def hit(day, *m):
    s, x, y = off(day, *m, -J.BEFORE, J.AFTER)
    return bool((np.hypot(x, y) <= 10).any())


ok = np.array([bool(J.right(Q[k], i, P[k])) for k, i in M])
print(f"level {h:.4f}, {len(M)} marks on {len(ds)} days, right {ok.sum()}, wrong {(~ok).sum()}")
group, when, last = [], [], []
for (k, i), r in zip(M, ok):
    m = [x[i] for x in Q[k][:5]]
    s, x, y = off(k, *m, -3600, 3600)
    r10, near = np.hypot(x, y) <= 10, np.hypot(x, y) <= 25
    right_time = (s >= -J.BEFORE) & (s <= J.AFTER)
    group.append("right" if r else "time only" if r10.any() else "place only" if (near & right_time).any() else "both" if near.any() else "nothing near")
    when.append(s[r10][np.argmin(abs(s[r10]))] / 60 if r10.any() and not r else np.nan)
group, when = np.array(group), np.array(when)
for g in ("time only", "place only", "both", "nothing near"):
    print(f"  {g:13s} {(group == g).sum():4d}")
print("  time only, tornado was over already:", (when < 0).sum(), " still to come:", (when > 0).sum())
wrong = [m for m, r in zip(M, ok) if not r]
good = [m for m, r in zip(M, ok) if r]


def others(k, i, lo, hi):
    """Other rows of the same storm, from lo to hi minutes on."""
    q = Q[k]
    t = q[0][i]
    same = by[k][q[6][i]]
    return [j for j in same if j != i and lo * 60 <= q[0][j] - t <= hi * 60]


by = {k: {} for k in Q}
for k, q in Q.items():
    for i, n in enumerate(q[6]):
        by[k].setdefault(n, []).append(i)
isright = lambda k, j: bool(J.right(Q[k], j, P[k]))
for name, spans in (("wait", ((0, 10), (0, 20), (0, 30))), ("sooner", ((-10, 0), (-20, 0), (-30, 0)))):
    for lo, hi in spans:
        any_ = sum(any(isright(k, j) for j in others(k, i, lo, hi)) for k, i in wrong)
        there = sum(bool(others(k, i, lo, hi)) for k, i in wrong)
        print(f"  {name} {lo} to {hi} min: {any_} of {len(wrong)} wrong ones have a right row there ({there} have any row)")
print("everyone waits so long (first row of the storm at or after that; none: mark is lost):")
for w in (2, 4, 6, 10, 15, 20):
    new = []
    for k, i in M:
        o = others(k, i, w, w + 8)
        new.append(None if not o else isright(k, min(o, key=lambda j: Q[k][0][j])))
    new = np.array([-1 if x is None else int(x) for x in new])
    print(f"  {w:2d} min: lost {(new < 0).sum()} ({((new < 0) & ok).sum()} of them right before), wrong to right {((new == 1) & ~ok).sum()}, right to wrong {((new == 0) & ok).sum()}, right now {(new == 1).sum()} of {(new >= 0).sum()}")


# Place: rebuilt from distances, so that every shift goes through the judge's own window.
def frame(k, i, r):
    m = [x[i] for x in Q[k][:5]]
    s, x, y = off(k, *m, -J.BEFORE, J.AFTER)
    v = np.hypot(m[3], m[4])
    e, n = (m[3] / v, m[4] / v) if v > 1 else (0.0, 1.0)
    return e * x + n * y, n * x - e * y  # ahead, right


F = [frame(k, i, 0) for k, i in M]
for r in (5, 10):
    print(f"  any shift up to {r} km: {sum((np.hypot(a, b) <= 10 + r).any() for (a, b), o in zip(F, ok) if not o)} of the wrong ones")
grid = [(a, b) for a in np.arange(-8, 8.1, 2) for b in np.arange(-8, 8.1, 2)]
c = {g: sum((np.hypot(a - g[0], b - g[1]) <= 10).any() for a, b in F) for g in grid}
best = max(c, key=c.get)
print(f"  one shift for all: none {c[(0., 0.)]}, best {best} (km ahead, right) {c[best]}")
for name in ("still", "own mean of 30 min"):
    n = 0
    for k, i in M:
        q = Q[k]
        m = [x[i] for x in q[:5]]
        if name == "still":
            m[3] = m[4] = 0.0
        else:
            o = [j for j in by[k][q[6][i]] if -1800 <= q[0][j] - q[0][i] <= 0]
            m[3], m[4] = np.mean(q[3][o]), np.mean(q[4][o])
        n += hit(k, *m)
    print(f"  motion {name}: right {n}")
