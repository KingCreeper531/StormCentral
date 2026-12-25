"""
Ours against the rebuild of TORP's published recipe: right marks at the same number of marks (RULES.md, "The second opponent").

  python contest.py <work> <days.txt> <ours.parquet> <rebuild.parquet> <out.json> [--level 0.25] [--listed] [--also name=file …] [--secret] [--show] [--change text]

Rows as judge.py wants them (day, t, lat, lon, east, north, score, id). --listed: OUR places are the storm list's and are moved with
at_tornado first; the rebuild's never are, they stand at the rotation. Ours marks at --level, the rebuild's level is set so that it
makes as many marks on all days together. --also: other counts of ours that have to say the same, at the same number of marks.
<work> needs events/ and warn/. The result goes to <out.json>; only its SHA-256 is printed, unless --show. No day is ever named. --change: where the rebuild
departs from the paper, for the sentence (TORP.md).

"Right" is the judge's. Its parts: ahead = a tornado still to come when the mark begins, now = all others. Beside it the same marks
judged at 5 km instead of 10 and at 15 minutes instead of 30, tornadoes found, right marks before or without a warning, and both sides
at 2.7 and 5 marks a day.
"""
import argparse
import hashlib
import json
import math
import secrets

import numpy as np
import pandas as pd

import gain
import judge as J
import prepare

DRAWS, RANGE = 10000, (2.5, 97.5)
PARTS = ("right", "ahead", "now", "found", "at 5 km", "within 15 minutes", "before or without a warning")
OTHER_RATES = (2.7, 5.0)
WORDS = {1: "ours is ahead", -1: "the rebuild is ahead", 0: "no difference shown"}
# What may be said. On open days a lead of ours is never called better: only a block decides.
OPEN = {1: "Only the test on secret days decides.", -1: "The rebuild was ahead on these days.", 0: "That shows no difference, which doesn't mean that they are equal."}
SECRET = {1: "Our system is better than our rebuild of TORP's published recipe.", -1: "The rebuild is better than our system.", 0: OPEN[0]}


def right(q, i, points, near, after):
    """J.right with another distance and time."""
    t, lat, lon, east, north = (x[i] for x in q[:5])
    pt, pla, plo, pid = points
    a, b = np.searchsorted(pt, t - J.BEFORE), np.searchsorted(pt, t + after, side="right")
    d = pt[a:b] - t
    y = (pla[a:b] - lat) * J.KM - north * d / 1000
    x = (plo[a:b] - lon) * J.KM * math.cos(math.radians(lat)) - east * d / 1000
    return set(pid[a:b][x * x + y * y <= near**2].tolist())


def side(said, days, tor, war, level=None, marks=None):
    """Per day: marks and every part. At a level, or with at most `marks` marks in all."""
    import shapely

    by = dict(tuple(said.groupby("day")))
    tables, begins = [J.table(by.get(d, said[:0])) for d in days], [prepare.run.begins(d) for d in days]
    if level is None:
        level = gain.level([q for q in tables if len(q[0])], [b for q, b in zip(tables, begins) if len(q[0])], marks)
    out = {k: np.zeros(len(days)) for k in ("marks", *PARTS)}
    for d, (day, q, b) in enumerate(zip(days, tables, begins)):
        near = [x for x in tor if x["t1"] > b - 7200 and x["t0"] < b + 93600]
        points, found = J.path(near), set()
        for i in J.marks(q, level):
            r = [near[k] for k in J.right(q, i, points)]
            found |= {x["id"] for x in r if x["day"] == day}
            t = q[0][i]
            if not b <= t < b + 86400:
                continue
            out["marks"][d] += 1
            if r:
                spots = [(q[2][i], q[1][i])] + [(x["lon"], x["lat"]) for x in r]
                out["right"][d] += 1
                out["ahead" if any(x["t0"] >= t for x in r) else "now"][d] += 1
                out["before or without a warning"][d] += not any(w["t0"] <= t < w["t1"] and any(shapely.contains_xy(w["area"], x, y) for x, y in spots) for w in war)
                out["at 5 km"][d] += bool(right(q, i, points, 5, J.AFTER))
                out["within 15 minutes"][d] += bool(right(q, i, points, J.NEAR_KM, 15 * 60))
        out["found"][d] = len(found)
    return out, float(level)


def difference(a, b, w, big):
    """Ours minus theirs: in all, its 95% range, and both without the three biggest days."""
    d = a - b
    e = d.copy()
    e[big] = 0
    r = lambda x: [round(float(v), 1) for v in np.percentile(x @ w, RANGE)]
    return {"ours": int(a.sum()), "rebuild": int(b.sum()), "difference": int(d.sum()), "range": r(d), "without the three biggest days": int(e.sum()), "its range": r(e)}


def verdict(x):
    lo, hi, rest = *x["range"], x["without the three biggest days"]
    return 1 if lo > 0 and rest > 0 else -1 if hi < 0 and rest < 0 else 0


def contest(ours, theirs, days, tor, war, level, also=()):
    total = np.array([sum(x["day"] == d for x in tor) for d in days], float)
    J.DRAWS = DRAWS
    w, big = J.draws(days), np.argsort(-total, kind="stable")[:3]
    both = lambda a, b: {k: difference(a[k], b[k], w, big) for k in PARTS}
    a, _ = side(ours, days, tor, war, level=level)
    n = int(a["marks"].sum())
    b, h = side(theirs, days, tor, war, marks=n)
    out = {"days": len(days), "tornadoes": int(total.sum()), "marks": {"ours": n, "rebuild": int(b["marks"].sum())}, "levels": [level, h], "main": both(a, b), "also": {}, "at other rates": {}}
    if b["marks"].sum() < 0.99 * n:
        raise SystemExit(f"not the same number of marks: {n} and {b['marks'].sum():.0f}")
    for name, q in also:
        c, g = side(q, days, tor, war, marks=n)
        out["also"][name] = {"marks": int(c["marks"].sum()), "level": g, **difference(c["right"], b["right"], w, big)}
    for rate in OTHER_RATES:
        goal = rate * len(days)
        try:
            c, e = side(ours, days, tor, war, marks=goal)[0], side(theirs, days, tor, war, marks=goal)[0]
        except SystemExit as x:  # a side that doesn't write enough rows
            out["at other rates"][str(rate)] = str(x)
            continue
        out["at other rates"][str(rate)] = {k: difference(c[k], e[k], w, big) for k in ("right", "found")}
    main = verdict(out["main"]["right"])
    out["verdict"] = WORDS[main if all(verdict(x) == main for x in out["also"].values()) else 0]
    out["main count alone"] = WORDS[main]
    sign = np.sign(out["main"]["right"]["difference"])
    turned = [k for k in PARTS[1:] if np.sign(out["main"][k]["difference"]) == -sign != 0]
    turned += [f"{k} at {rate} marks a day" for rate, x in out["at other rates"].items() if isinstance(x, dict) for k in x if np.sign(x[k]["difference"]) == -sign != 0]
    out["points the other way"] = turned
    return out


def sentence(r, secret=False, change=None):
    m, x = r["main"], r["main"]["right"]
    days = f"{r['days']} secret days" if secret else f"{r['days']} days open to us"
    s = f"On {days}, at {r['marks']['ours']:,} marks each, our system had {x['ours']} right marks, a rebuild of TORP's published recipe{f', with one change ({change}),' if change else ''} {x['rebuild']} (95% range of the difference {x['range'][0]:+.0f} to {x['range'][1]:+.0f}). "
    s += (SECRET if secret else OPEN)[next(k for k, v in WORDS.items() if v == r["verdict"])] + " "
    s += f"{m['ahead']['ours']} of our {x['ours']} came before the tornado, {m['ahead']['rebuild']} of its {x['rebuild']}. We found {m['found']['ours']} of {r['tornadoes']:,} tornadoes, it found {m['found']['rebuild']}. "
    if r["points the other way"]:
        s += "It points the other way for: " + ", ".join(r["points the other way"]) + ". "
    return s + "Ours also reads NOAA's ProbSevere, storm lists and a second tilt; the recipe reads one scan of one radar. NOAA's own TORP wasn't tested."


def load(f, days, listed):
    q = pd.read_parquet(f) if f.endswith(".parquet") else pd.read_csv(f, dtype={"day": str, "id": str})
    q = q.assign(day=q.day.astype(str), id=q.id.astype(object).fillna("").astype(str), t=q.t.astype(float))
    q = q[q.day.isin(set(days))]
    b = q.day.map(prepare.run.begins)
    q = q[(q.t >= b - 2700) & (q.t <= b + 86400 + 1800)]
    if q[["t", "lat", "lon", "east", "north", "score"]].isna().any(axis=None):
        raise SystemExit(f"{f}: rows with gaps")
    return J.at_tornado(q) if listed else q


def main():
    a = argparse.ArgumentParser()
    for x in ("work", "days", "ours", "rebuild", "out"):
        a.add_argument(x)
    a.add_argument("--level", type=float, default=0.25), a.add_argument("--also", action="append", default=[])
    for x in ("--listed", "--secret", "--show"):
        a.add_argument(x, action="store_true")
    a.add_argument("--change")
    a = a.parse_args()
    days = sorted(set(open(a.days).read().split()))
    theirs = load(a.rebuild, days, False)
    still = float((np.hypot(theirs.east, theirs.north) < 1).mean())
    r = contest(load(a.ours, days, a.listed), theirs, days, prepare.tornadoes(a.work), prepare.warnings(a.work), a.level, [(n, load(f, days, a.listed)) for n, f in (x.split("=", 1) for x in a.also)])
    r["rows of the rebuild that stand still"] = round(still, 4)
    r["sentence"], r["salt"] = sentence(r, a.secret, a.change), secrets.token_hex(16)
    text = json.dumps(r, indent=1)
    open(a.out, "w", encoding="utf-8").write(text)
    print("SHA-256 of the result:", hashlib.sha256(text.encode()).hexdigest())
    if a.show:
        print(text)


if __name__ == "__main__":
    main()
