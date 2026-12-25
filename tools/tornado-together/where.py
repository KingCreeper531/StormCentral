"""
Where do two lists of marks differ, by kind of storm, distance, hour, warning?  Only to describe; nothing is chosen by it.

  python where.py <work> <list a> <list b> <days> <folder of storm lists> [marks a day, 2.7]

The storm lists come from ../tornado-look/v2/lists.py. What each row of the table means: ROUNDS.md, "Where the two paths differ".
"""
import math
import os
import sys

import numpy as np
import pandas as pd

import rows
import count as C
import differ as D
import judge as J

from storms import RADARS  # noqa: E402

LA, LO = np.array(list(RADARS.values())).T
km = lambda la, lo, a, o: np.hypot((np.asarray(a) - la) * J.KM, (np.asarray(o) - lo) * J.KM * math.cos(math.radians(la)))


def around(s, t, la, lo):
    """The listed storm at a place and moment, and how the others stand: from the storm list of one day."""
    out = {"rank": np.nan, "speed": np.nan, "how": None}
    if s is None:
        return out
    a, b = np.searchsorted(s.t, [t - 600, t], side="left"), None
    x = s.iloc[a[0]:np.searchsorted(s.t, t, side="right")]
    x = x[(abs(x.LAT - la) < 1) & (abs(x.LON - lo) < 1.5)]
    if not len(x):
        return out
    d = km(la, lo, x.LAT, x.LON)
    if d.min() <= 15:
        near = x[d <= 15]
        out["rank"], out["speed"] = near["rank"].max(), near.SKNT.iloc[int(np.argmin(d[d <= 15]))]
        first = near.RANGE.idxmin()
        x = x[x.NEXRAD == near.NEXRAD[first]]  # one radar only, the nearest one that lists it: else each storm stands there several times
        x = x[x.t == x.t.max()]
        x = x[(km(la, lo, x.LAT, x.LON) <= 75) & (x.MAX_DBZ >= 45)]
        out["how"] = "alone" if len(x) <= 2 else "group"
        if len(x) >= 5:
            p = np.c_[(x.LAT - la) * J.KM, (x.LON - lo) * J.KM * math.cos(math.radians(la))]
            e = np.sqrt(np.maximum(np.linalg.eigvalsh(np.cov(p.T)), 1e-9))
            if e[1] >= 2.5 * e[0]:
                out["how"] = "row"
    return out


def facts(t, la, lo, storms, war, day):
    import datetime as dt

    import shapely

    hour = ((t % 86400) / 3600 + lo / 15) % 24
    f = {"radar km": km(la, lo, LA, LO).min(), "night": not 7 <= hour < 19, "evening": 16 <= hour < 21, "winter half": dt.date.fromisoformat(day).month in (10, 11, 12, 1, 2, 3)}
    f["warned"] = any(w["t0"] <= t < w["t1"] and shapely.contains_xy(w["area"], lo, la) for w in war)
    return f | around(storms, t, la, lo)


def highest(q, t, la, lo):
    """The other list's highest chance within 10 km in the half hour before, its marks moved on with the storm."""
    x = q[(q.t > t - 1800) & (q.t <= t)]
    if not len(x):
        return np.nan
    d = t - x.t.to_numpy(float)
    y = (la - x.lat.to_numpy()) * J.KM - x.north.to_numpy() * d / 1000
    e = (lo - x.lon.to_numpy()) * J.KM * math.cos(math.radians(la)) - x.east.to_numpy() * d / 1000
    v = x.score.to_numpy()[np.hypot(y, e) <= 10]
    return v.max() if len(v) else np.nan


def one(a):
    day, qa, qb, ha, hb, tor, war, path = a
    s = pd.read_parquet(path).sort_values("t") if os.path.exists(path) else None
    s = s.reset_index(drop=True) if s is not None else None
    ma, mb = D.begun(qa, ha, tor, day), D.begun(qb, hb, tor, day)
    got = [set().union(*(x[5] for x in m)) for m in (ma, mb)]
    T, F = [], []
    for j, x in enumerate(tor):
        if x["day"] != day:
            continue
        who = {(1, 1): "both", (1, 0): "a", (0, 1): "b", (0, 0): "none"}[(j in got[0], j in got[1])]
        t, la, lo = x["t0"], x["lat"], x["lon"]
        p = x["pieces"]
        long = sum(math.hypot((c[4] - c[2]) * J.KM, (c[5] - c[3]) * J.KM * math.cos(math.radians(c[2]))) for c in p)
        T.append({"day": day, "who": who, "ef2": x["ef"] >= 2, "long": long, "minutes": (x["t1"] - t) / 60, "a": highest(qa, t, la, lo) / ha, "b": highest(qb, t, la, lo) / hb} | facts(t, la, lo, s, war, day))
    for who, m, o, q, h in (("a", ma, mb, qb, hb), ("b", mb, ma, qa, ha)):
        for x in m:
            if x[5]:
                continue
            t, la, lo = x[0], x[1], x[2]
            shared = any(D.together(x, y) for y in o)
            near = any(z["t0"] - 3600 <= t <= z["t1"] + 3600 and min(km(la, lo, c[k], c[k + 1]) for c in z["pieces"] for k in (2, 4)) <= 25 for z in tor)
            F.append({"day": day, "who": "both " + who if shared else who, "near miss": near, "other": highest(q, t, la, lo) / h} | facts(t, la, lo, s, war, day))
    return T, F


SHOWN = {
    "EF2 and stronger": lambda q: q.ef2, "path of 5 km and longer": lambda q: q.long >= 5, "on the ground 10 minutes and longer": lambda q: q.minutes >= 10,
    "tornado within 25 km and an hour": lambda q: q["near miss"],
    "nearest radar beyond 80 km": lambda q: q["radar km"] > 80, "beyond 120 km": lambda q: q["radar km"] > 120,
    "7 pm to 7 am by the sun": lambda q: q.night, "4 to 9 pm": lambda q: q.evening, "October to March": lambda q: q["winter half"],
    "warning in force there": lambda q: q.warned,
    "listed storm within 15 km": lambda q: q["rank"].notna(), "of those: rotation rank 5 and more": lambda q: (q["rank"] >= 5).where(q["rank"].notna()),
    "of those: 40 knots and faster": lambda q: (q.speed >= 40).where(q.speed.notna()),
    "of those: alone": lambda q: (q.how == "alone").where(q.how.notna()), "of those: in a row": lambda q: (q.how == "row").where(q.how.notna()), "of those: in a group": lambda q: (q.how == "group").where(q.how.notna()),
}


def shown(q, who, days):
    """Shares of 100 for each group; the difference between the first two with its 90% range over blocks of days."""
    W = J.draws(days)
    at = {d: i for i, d in enumerate(days)}
    head = [*who, f"{list(who)[0]} minus {list(who)[1]}"]
    lines = ["| Of 100 | " + " | ".join(head) + " |", "|---" * (len(head) + 1) + "|", "| number | " + " | ".join(str(int(q.who.isin(v).sum())) for v in who.values()) + " | |"]
    for name, f in SHOWN.items():
        try:
            v = f(q).astype(float)
        except (KeyError, AttributeError):
            continue
        one, many = [], []
        for g in who.values():
            k = (q.who.isin(g) & v.notna()).to_numpy()
            i = q.day[k].map(at).to_numpy()
            s, n = np.bincount(i, v[k], len(days)), np.bincount(i, minlength=len(days))
            one.append(100 * s.sum() / max(n.sum(), 1))
            with np.errstate(all="ignore"):
                many.append(100 * (s @ W) / (n @ W))
        lo, hi = np.nanpercentile(many[0] - many[1], [5, 95])
        lines.append(f"| {name} | " + " | ".join(f"{x:.0f}" for x in one) + f" | {one[0] - one[1]:+.0f} [{lo:+.0f} to {hi:+.0f}] |")
    return "\n".join(lines)


def main(work, a, b, listed, lists, goal=2.7):
    from multiprocessing import Pool

    want = open(listed).read().split()
    a, b, days, truth = rows.load(a, want), rows.load(b, want), rows.allowed(want), C.Truth(work)
    w = rows.day_weights(days, work)
    W = np.array([w[d] for d in days])
    h = [D.threshold(C.Counted(truth, days, q), W, float(goal)) for q in (a, b)]
    A, B = (dict(tuple(q.groupby("day"))) for q in (a, b))
    with Pool(4) as p:
        got = p.map(one, [(d, A.get(d, a[:0]), B.get(d, b[:0]), *h, *truth.near(d), f"{lists}/{d}.parquet") for d in days], chunksize=2)
    T, F = (pd.DataFrame([x for g in got for x in g[k]]) for k in (0, 1))
    print("levels", [round(float(x), 3) for x in h], "days with a storm list", sum(os.path.exists(f"{lists}/{d}.parquet") for d in days), "of", len(days))
    print("\nTornadoes\n" + shown(T, {"only 1": ["a"], "only 2": ["b"], "both": ["both"], "neither": ["none"]}, days))
    print("\nWrong marks\n" + shown(F, {"only 1": ["a"], "only 2": ["b"], "both (of 1)": ["both a"], "both (of 2)": ["both b"]}, days))
    cut = lambda x: pd.cut(x.fillna(-1), [-2, -0.5, 0.25, 0.5, 0.75, 1, 99], labels=["nothing", "under a quarter", "to a half", "to three quarters", "just under", "above"]).value_counts(sort=False).to_dict()
    for name, x in (("found only by 1: path 2's highest chance, of its level", T.b[T.who == "a"]), ("found only by 2: path 1's", T.a[T.who == "b"]), ("neither: path 1's", T.a[T.who == "none"]), ("neither: path 2's", T.b[T.who == "none"]),
                    ("wrong only of 1: path 2's", F.other[F.who == "a"]), ("wrong only of 2: path 1's", F.other[F.who == "b"])):
        print(name, cut(x))
    return T, F


if __name__ == "__main__":
    main(*sys.argv[1:])
