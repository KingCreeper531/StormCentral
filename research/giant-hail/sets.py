"""
Which storms are compared: every giant-hail storm with all small-hail storms of the same day within 300 km and 3 hours.

  python sets.py open|closed      → HAIL_WORK/sets-open.parquet (set, name, tor) and its storms, storms.parquet's rows
Both kinds: 300 people or more within 8 km of the way around T, and reports from at least 2 places or 2,000 people; sun no
lower than 6 degrees below the horizon; followed on radar for 30 minutes or more. At most the 6 nearest small storms (in km and minutes).
Fake sets: small storms only (fakes()).
"""
import sys

import numpy as np
import pandas as pd

from where import WORK, check

KM, HOURS, MOST = 300, 3, 6
FAKE = ("mesh_t", "people")


def fit(o):
    return o[(o.why == "") & (o.people >= 300) & ((o.places >= 2) | (o.people >= 2000)) & (o.sun > -6) & (o.age >= 30)]


def fresh(o, part):
    """Without storms, giant or small, that had any hail report within 12 km of their followed way from 120 to 10 minutes before T."""
    from storms import en, reports

    r, w = reports(), pd.read_parquet(f"{WORK}/way-{part}.parquet")
    T, LA, LO = (r[k].to_numpy() for k in ("t", "lat", "lon"))
    g, keep = dict(list(w[w.name.isin(o.name)].groupby("name"))), []
    for q in o.itertuples():
        a, b = np.searchsorted(T, [q.t - 7200, q.t - 600])
        p = g[q.name].sort_values("t")
        k = np.arange(a, b)
        k = k[T[k] >= p.t.iloc[0] - 300]
        dx, dy = en(LA[k], LO[k], np.interp(T[k], p.t, p.lat), np.interp(T[k], p.t, p.lon))
        keep.append(not (np.hypot(dx, dy) <= 12).any() and q.first >= q.t - 600)
    return o[np.array(keep)]


def near(b, r):
    x = (b.lon - r.lon) * 111.2 * np.cos(np.radians((b.lat + r.lat) / 2))
    d = np.hypot(x, (b.lat - r.lat) * 111.2)
    m = (d <= KM) & ((b.t - r.t).abs() <= HOURS * 3600)
    return b[m].assign(far=d[m] / KM + (b.t[m] - r.t).abs() / 3600 / HOURS)


def real(o):
    rows = []
    for d, g in o.groupby("day"):
        small = g[g.giant == 0]
        for r in g[g.giant == 1].itertuples():
            k = near(small, r).nsmallest(MOST, "far")
            if len(k):
                rows += [(r.name, r.name, True, r.spell, d)] + [(r.name, n, False, r.spell, d) for n in k.name]
    return pd.DataFrame(rows, columns=["set", "name", "tor", "spell", "day"])


def fakes(o, by):
    """Small storms only: the event is the storm with the most of `by` among those near it; each storm in one set at most."""
    rows, rnd = [], np.random.default_rng(5)
    for d, g in o[o.giant == 0].groupby("day"):
        left = g.assign(tie=rnd.random(len(g))).sort_values([by, "tie"], ascending=False)
        while len(left) > 1:
            r = left.iloc[0]
            k = near(left.iloc[1:], r).nsmallest(MOST, "far")
            k = k[k[by] < r[by]]
            if len(k):
                rows += [(r["name"], r["name"], True, r.spell, d)] + [(r["name"], n, False, r.spell, d) for n in k.name]
            left = left[~left.name.isin([r["name"], *k.name])]
    return pd.DataFrame(rows, columns=["set", "name", "tor", "spell", "day"])


if __name__ == "__main__":
    part = sys.argv[1]
    check(part)
    o = pd.read_parquet(f"{WORK}/storms-{part}.parquet")
    s = real(fit(o))
    s.to_parquet(f"{WORK}/sets-{part}.parquet")
    f = [fakes(fit(o), by) for by in FAKE]
    e = fresh(fit(o), part)  # the same without storms with earlier hail (final.py)
    need = (s, *f, fakes(fit(o), "size"), real(e), *(fakes(e, by) for by in (*FAKE, "size")))
    e[["name"]].to_parquet(f"{WORK}/fresh-{part}.parquet")
    q = o[o.name.isin([n for g in need for n in g.name])].reset_index(drop=True)
    q.to_parquet(f"{WORK}/used-{part}.parquet")
    print(f"giant storms {s.tor.sum()}, small {s[~s.tor].name.nunique()}, all storms to measure {len(q)}, per set {(~s.tor).sum() / s.tor.sum():.1f}, days {s.day.nunique()}, spells {s.spell.nunique()}")
    print("sets on the biggest days", s[s.tor].groupby("day").size().nlargest(5).to_dict())
    for by, g in zip(FAKE, f):
        g.to_parquet(f"{WORK}/fakes-{by}-{part}.parquet")
        print(f"fake by {by}: {g.tor.sum()} sets, {g.spell.nunique()} spells")
