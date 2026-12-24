"""
What has already happened, for every row of path 1's table: the 11 numbers of ROUNDS.md.

  python past.py <newer-days.parquet> <days.txt> <reports folder> <debris folder> <out.parquet>

Everything in a row was known at its `known`. Truth isn't read here.
"""
import os
import sys

import numpy as np
import pandas as pd

import reports

KM = 111.195
SENT_S, CALC_S, OLD_S, HALF_S = 120, 40, 12 * 60, 30 * 60
HOURS, OWN_KM, LOW, PEAK = 3 * 3600, 15.0, 0.001, 0.10
A = ["a1_own", "a2_50", "a3_100", "a4_200"]
B = ["b1_now", "b2_half"]
C = ["c1_age", "c2_before", "c3_peaks", "c4_mean", "c5_near"]


def table(path, days):
    d = pd.read_parquet(path, columns=["day", "storm", "known", "lat", "lon", "east", "north", "second", "first"])
    d["day"] = d.day.astype(str)
    d = d[d.day.isin(set(days))]
    d["t"] = d.known.dt.tz_convert(None).astype("datetime64[ms]").astype("int64") / 1000
    return d.sort_values(["day", "t"], kind="stable")


def logit(p):
    p = np.clip(np.asarray(p, float), LOW, 1 - LOW)
    return np.log(p / (1 - p))


def km(la, lo, la1, lo1):
    return np.hypot((la1 - la) * KM, (lo1 - lo) * KM * np.cos(np.radians(la)))


def peaks(p):
    """Separate peaks above 0.10 with a fall to under half between two."""
    n, top, low, up = 0, 0.0, 1.0, False
    for x in p:
        if up:
            top = max(top, x)
            if x < top / 2:
                up, low = False, x
        else:
            low = min(low, x)
            if x > PEAK and x > 2 * low or n == 0 and x > PEAK:
                up, top, n = True, x, n + 1
    return n


def one(d, r, deb):
    """d: a day's rows in order of time."""
    t, la, lo, u, v, p, s = (d[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north", "first", "storm"))  # `second` knows the judged days, `first` none after 2022
    out = {k: np.zeros(len(d)) for k in A + B + C}
    own = {k: np.flatnonzero(s == k) for k in np.unique(s)}
    ev, ready, rla, rlo = r.event.to_numpy(float), r.sent.to_numpy(float) + SENT_S, r.lat.to_numpy(float), r.lon.to_numpy(float)
    for i in range(len(d)):
        k = (ready <= t[i]) & (ev >= t[i] - HOURS) & (ev <= t[i])
        if k.any():
            x = km(la[i], lo[i], rla[k], rlo[k])
            for c, far in zip(A[1:], (50, 100, 200)):
                out[c][i] = np.log1p((x <= far).sum())
            # Where was the storm then? Between two of its rows, or moved back from its first with that row's motion. Only rows up to now.
            j = own[s[i]]
            j = j[: np.searchsorted(j, i, side="right")]
            e = ev[k]
            back = np.minimum(e - t[j[0]], 0)
            a = np.interp(e, t[j], la[j]) + v[j[0]] * back / 1000 / KM
            o = np.interp(e, t[j], lo[j]) + u[j[0]] * back / 1000 / (KM * np.cos(np.radians(a)))
            out[A[0]][i] = (km(a, o, rla[k], rlo[k]) <= OWN_KM).any()
    for k, j in own.items():
        tt, pp = t[j], p[j]
        out["c1_age"][j] = np.minimum((tt - tt[0]) / 60, 180)
        for n, i in enumerate(j):
            ago = tt[n] - tt[: n + 1]
            b, h, two = (ago >= 1800) & (ago <= 7200), ago <= 3600, ago <= 7200
            out["c2_before"][i] = logit(pp[: n + 1][b].max() if b.any() else LOW)
            out["c4_mean"][i] = logit(pp[: n + 1][h].mean())
            out["c3_peaks"][i] = peaks(pp[: n + 1][two])
        q = deb[deb.storm == k].sort_values("ready")
        if len(q):
            ready_, start, area = q.ready.to_numpy() + CALC_S, q.start.to_numpy(), np.log1p(q.area.fillna(0).to_numpy(float))
            for i in j:
                w = (ready_ <= t[i]) & (start >= t[i] - HALF_S)
                if w.any():
                    out["b2_half"][i] = area[w].max()
                    m = np.flatnonzero(w)[start[w].argmax()]
                    out["b1_now"][i] = area[m] if start[m] >= t[i] - OLD_S else 0.0
    # The neighbours: each other storm's highest chance in the last 2 hours, at its latest place.
    names = np.array(sorted(own))
    for i in range(len(d)):
        a, b = np.searchsorted(t, t[i] - 7200), np.searchsorted(t, t[i], side="right")
        z = pd.DataFrame({"s": s[a:b], "p": p[a:b], "la": la[a:b], "lo": lo[a:b]})
        z = z[z.s != s[i]]
        if len(z):
            near = km(la[i], lo[i], z.la.to_numpy(), z.lo.to_numpy()) <= 200
            z = z[near]
            if len(z):
                best = np.zeros(int(names.max()) + 1)
                np.maximum.at(best, z.s.to_numpy(int), z.p.to_numpy())
                out["c5_near"][i] = np.log1p(best.sum())
    return pd.DataFrame(out, index=d.index).astype("float32")


def job(a):
    d, x, lsr, deb = a
    f = f"{deb}/{x}.parquet"
    return one(d, reports.load(lsr, [x]), pd.read_parquet(f) if os.path.exists(f) else pd.DataFrame(columns=["storm", "ready", "start", "area"]))


if __name__ == "__main__":
    from multiprocessing import Pool

    path, listed, lsr, deb, to = sys.argv[1:]
    days = open(listed).read().split()
    d = table(path, days)
    todo = sorted(((g, x, lsr, deb) for x, g in d.groupby("day", sort=False)), key=lambda a: -len(a[0]))
    with Pool(4) as p:
        out = pd.concat(p.map(job, todo, chunksize=1)).sort_index()
    out.to_parquet(to)
    print(len(out), "rows"), print(out.describe().T.round(3).to_string())
