"""
Sorts the tornadoes of found.py by PLAN.md.  python sort.py <tornadoes.parquet> <rotation folder> <storm lists folder> <work> [out.parquet]
"""
import glob
import json
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
BACK = (30, 24, 18, 12, 6)
KM = 111.195
TEXT = {
    "tropical": r"\bhurricane\b|tropical (?:storm|depression|cyclone|system)|remnants of (?:hurricane|tropical)",
    "landspout": r"land\s?-?spout|water\s?-?spout|non-?\s?supercell",
    "line": r"\bqlcs\b|quasi-?\s?linear|squall line|\bbow(?:ing)?\b|line segment|line of (?:\w+ ){0,3}(?:storms|thunderstorms)|linear|mesovort|leading edge",
    "single": r"supercell",
}


def texts(work, ids):
    c = ["EVENT_ID", "EPISODE_NARRATIVE", "EVENT_NARRATIVE"]
    q = pd.concat([pd.read_csv(f, dtype=str, usecols=c) for f in sorted(glob.glob(f"{work}/events/*.csv.gz"))])
    q = q[q.EVENT_ID.isin(ids)].fillna("").set_index("EVENT_ID")
    return q.EVENT_NARRATIVE.to_dict(), q.EPISODE_NARRATIVE.to_dict()


def kinds(t, work):
    event, episode = texts(work, {i for x in t.ids for i in x.split(",")})
    has = lambda name, s: pd.Series(s).str.contains(TEXT[name], case=False, regex=True).to_numpy()
    ev = [" ".join(event.get(i, "") for i in x.split(",")) for x in t.ids]
    ep = [" ".join(episode.get(i, "") for i in x.split(",")) for x in t.ids]
    both = [a + " " + b for a, b in zip(ev, ep)]
    # An episode's text covers many storms: it names a line only if it speaks of no supercell.
    line_text = has("line", ev) | (has("line", ep) & ~has("single", both))
    line_seen = (t.long >= 100) & (t.long >= 3 * t.wide)
    out = np.select([has("tropical", both), has("landspout", ev), line_text | line_seen, has("single", both)], ["tropical", "landspout", "line", "single"], "other")
    how = np.select([out == "line"], [np.where(line_text & line_seen, "text and picture", np.where(line_text, "text", "picture"))], np.where(out == "other", "", "text"))
    return out, how


def listed(t, folder):
    """The best cell of the radars' storm lists a mark could have stood on: 0 none, 1 any, 2 rank 3 or more or a TVS (known by touchdown)."""
    out = np.zeros(len(t), int)
    for d, g in t.groupby("day"):
        c = pd.read_csv(f"{folder}/{d}.csv", dtype={"VALID": str}, usecols=["VALID", "RANGE", "TVS", "MESO", "DRCT", "SKNT", "LAT", "LON"], low_memory=False)
        s = ((pd.to_datetime(c.VALID, format="%Y%m%d%H%M") - pd.Timestamp(0)) // pd.Timedelta(seconds=1)).to_numpy()
        v = np.where(c.SKNT > 0, c.SKNT, 0) * 0.000514444
        u_, v_ = -v * np.sin(np.radians(c.DRCT.fillna(0))), -v * np.cos(np.radians(c.DRCT.fillna(0)))
        e, n = (np.where(v > 0.001, x / np.maximum(v, 1e-9), 0) for x in (u_, v_))
        strong = ((pd.to_numeric(c.MESO, errors="coerce").fillna(0) >= 3) | c.TVS.eq("TVS")).to_numpy()
        for i, x in g.iterrows():
            w = x.t0 - s
            k = (w >= 450) & (w <= 1800 + 450)
            y = (c.LAT - x.lat) * KM + v_ * w - (5.0 * n + 3.7 * e)  # moved on to touchdown, at the judge's better place
            z = (c.LON - x.lon) * KM * np.cos(np.radians(x.lat)) + u_ * w + (3.7 * n - 5.0 * e)
            near = k & (np.hypot(y, z).to_numpy() <= 10)
            out[t.index.get_loc(i)] = 2 if (near & strong).any() else int(near.any())
    return out


def level(a, b, share):
    """Levels for two measures, each let through equally often, so that together so many of 100 pass."""
    lo, hi = 0.0, share
    for _ in range(40):
        m = (lo + hi) / 2
        q = np.nanquantile(a, 1 - m / 100), np.nanquantile(b, 1 - m / 100)
        both = 100 * np.mean((a >= q[0]) | (b >= q[1]))
        lo, hi = (m, hi) if both < share else (lo, m)
    return q


def draws(days, n=2000):
    b, w = np.unique([pd.Timestamp(d).toordinal() // 5 for d in days], return_inverse=True)
    return np.random.default_rng(1).multinomial(len(b), np.full(len(b), 1 / len(b)), n)[:, w]


def share(k, t):
    """So many of 100, with its 90% range over blocks of 5 days."""
    k = np.asarray(k, float)
    if not len(k):
        return "–"
    w = draws(t.day)
    r = 100 * (w @ k) / np.maximum(w.sum(1), 1)
    return f"{100 * k.mean():.0f} [{np.percentile(r, 5):.0f} to {np.percentile(r, 95):.0f}]"


def main(file, rot, lists, work, out=None):
    t = pd.read_parquet(file)
    r = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(f"{rot}/*.parquet"))], ignore_index=True)
    for f in ("ll", "ml"):
        for k in (5, 10):
            r[f"{f}{k}"] = r[[f"{f}{k}_{m}" for m in BACK]].max(axis=1)
    base = r[(r.who > 0) & r.ll10.notna()]
    t = t.merge(r[r.who == 0].drop(columns=["who", "lat", "lon"]), on="id", how="left", validate="1:1")
    print(len(t), "tornadoes,", int(t.ll10.isna().sum()), "without pictures;", len(base), "places without a tornado")
    radars = np.array(list(json.load(open(os.path.join(HERE, "../tornado-look/radars.json"))).values()), float)[:, :2]
    t["radar"] = [np.hypot((radars[:, 0] - a) * KM, (radars[:, 1] - b) * KM * np.cos(np.radians(a))).min() for a, b in zip(t.lat, t.lon)]
    t["type"], t["how"] = kinds(t, work)
    t["cell"] = listed(t, lists)
    t["missed"] = ~(t.one_found | t.two_found)
    t["before"] = t.warned > 0
    t["minutes"] = (t.t1 - t.t0) / 60
    for k in (5, 10):
        for s in (5, 10, 20):
            q = level(base[f"ll{k}"].to_numpy(), base[f"ml{k}"].to_numpy(), s)
            t[f"radar_trace_{k}_{s}"] = (t[f"ll{k}"] >= q[0]) | (t[f"ml{k}"] >= q[1])
            if k == 10:
                print(f"level at {s} of 100: low {q[0]:.1f}, middle {q[1]:.1f}")
    t["trace"] = t.radar_trace_10_10 | t.before
    if out:
        t.to_parquet(out)
    m = t[t.missed]
    print("\nmissed", len(m), "of", len(t))
    for k in (10, 5):
        for s in (5, 10, 20):
            a = m[f"radar_trace_{k}_{s}"]
            print(f"  {k} km, {s} of 100: radar trace {share(a, m)}; no trace at all {share(~(a | m.before), m)} = {int((~(a | m.before)).sum())}; the found ones: radar trace {share(t[~t.missed][f'radar_trace_{k}_{s}'], t[~t.missed])}")
    for n, f in (("EF0, EF1 and unknown", m.ef < 2), ("EF2 and stronger", m.ef >= 2)):
        for s in (5, 10, 20):
            a = ~(m[f"radar_trace_10_{s}"] | m.before)[f]
            print(f"  missed {n}, {s} of 100: no trace {share(a, m[f])} = {int(a.sum())} of {len(a)}")
    groups = {
        "days since 2023": lambda x: x.group == "new", "days up to 2022": lambda x: x.group == "old",
        "EF unknown": lambda x: x.ef < 0, "EF0": lambda x: x.ef == 0, "EF1": lambda x: x.ef == 1, "EF2 and stronger": lambda x: x.ef >= 2,
        "track under 1 km": lambda x: x.km < 1, "1 to 5 km": lambda x: x.km.between(1, 5, inclusive="left"), "5 km and more": lambda x: x.km >= 5,
        "on the ground up to 2 min": lambda x: x.minutes <= 2, "3 to 9 min": lambda x: x.minutes.between(2, 9.99, inclusive="right"), "10 min and more": lambda x: x.minutes >= 10,
        "tropical": lambda x: x.type == "tropical", "landspout": lambda x: x.type == "landspout", "line": lambda x: x.type == "line", "single": lambda x: x.type == "single", "other": lambda x: x.type == "other",
        "radar under 60 km": lambda x: x.radar < 60, "60 to 100": lambda x: x.radar.between(60, 100, inclusive="left"), "100 to 150": lambda x: x.radar.between(100, 150, inclusive="left"), "over 150": lambda x: x.radar >= 150,
        "listed storm, rank 3+": lambda x: x.cell == 2, "listed storm, weaker": lambda x: x.cell == 1, "no listed storm": lambda x: x.cell == 0,
        "warned before": lambda x: x.before, "warned only after": lambda x: x.warned <= 0, "never warned": lambda x: x.warned.isna(),
        "path 2: no place": lambda x: x.two_top == 0, "path 2: under half its level": lambda x: (x.two_top > 0) & (x.two_top < x.two_level / 2), "path 2: half its level and more": lambda x: x.two_top >= x.two_level / 2,
        "path 1: no storm": lambda x: x.one_top == 0, "path 1: under half its level": lambda x: (x.one_top > 0) & (x.one_top < x.one_level / 2), "path 1: half its level and more": lambda x: x.one_top >= x.one_level / 2,
    }  # fmt: skip
    print("\n| | all | found | missed | of them no trace | with a trace |")
    for n, f in groups.items():
        a, b = t[f(t)], m[f(m)]
        print(f"| {n} | {len(a)} | {len(a) - len(b)} | {len(b)} | {int((~b.trace).sum())} | {int(b.trace.sum())} |")
    print("\nhow lines were told:", t[t.type == "line"].how.value_counts().to_dict())


if __name__ == "__main__":
    main(*sys.argv[1:])
