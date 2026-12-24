"""
The goal of round 4: at the same number of marks a day, more right marks before any warning (or without one) than ProbTor at
the listed storms has.

  python early.py <work> <table folder> <scores> <list of days> <way>…
"""
import os
import sys

import numpy as np

import report as R
import train as T

J = R.J
J.PROBTOR = np.r_[np.arange(2, 20, 2), np.arange(20, 60, 5), np.arange(60, 100)].astype(float)
A_DAY = (0.7, 1.4, 2.7, 5, 8)


def early_at(r, s, goal):
    """Per day: early right marks of a source with its threshold moved until it makes `goal` marks in all."""
    m, e = r.n[s][0].sum(1), r.early[s][0]
    k = np.flatnonzero(m >= goal)
    if not len(k):
        return e[0], r.n[s][1, 0]
    a, b = k[-1], min(k[-1] + 1, len(m) - 1)
    f = 0 if m[a] == m[b] else (m[a] - goal) / (m[a] - m[b])
    return e[a] * (1 - f) + e[b] * f, r.n[s][1, a] * (1 - f) + r.n[s][1, b] * f


def judged(work, folder, scores, way, ds, files=1):
    said = R.said(folder, scores, way, ds, files)
    top = np.sort(said.groupby(["day", "id"]).score.max().to_numpy())[::-1]
    # Enough thresholds at the sure end, where the scores are few.
    fine = {f"a{i}": float(top[min(len(top) - 1, int(i))]) for i in np.geomspace(0.2 * len(ds), 14 * len(ds), 40)}
    return J.judge(work, ds, said, {"strong": 9.0} | fine)


def lines(r):
    out = []
    for g in A_DAY:
        goal = g * len(r.days)
        a, ra = early_at(r, "mine", goal)
        b, rb = early_at(r, "probtor_listed", goal)
        d = ((a - b) @ r.w) / len(r.days)
        pct = lambda x, y: J.between(J.share(x @ r.w, y @ r.w))
        out.append(f"  {g:3.1f} a day: early right marks {a.sum():5.1f} to ProbTor's {b.sum():5.1f}, difference a day {(a - b).sum() / len(r.days):.3f} {J.between(d, 3)};  right {ra.sum():.0f} : {rb.sum():.0f};  early of 100 right {100 * a.sum() / max(ra.sum(), 1):.0f} {pct(a, ra)} : {100 * b.sum() / max(rb.sum(), 1):.0f} {pct(b, rb)}")
    return out


if __name__ == "__main__":
    work, folder, scores, listed, *ways = sys.argv[1:]
    for w in ways:
        way, _, k = w.partition("@")
        ds = [d for d in sorted(T.allowed(open(listed).read().split())) if os.path.exists(f"{scores}/{way}-{d}.npy")]
        print(f"{w}, {len(ds)} days\n" + "\n".join(lines(judged(work, folder, scores, way, ds, int(k or 1)))), flush=True)
