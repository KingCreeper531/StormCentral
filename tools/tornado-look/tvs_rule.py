"""
The TVS marker with ProbTor (RULES-TVS-PROBTOR-2.md, and -3.md for the rule that was tested).

  python tvs_rule.py draw                      → tvs-rule-days.json
  python tvs_rule.py lists <work>              storm lists of those days
  python tvs_rule.py count <work>              needs frozen-tvs-probtor.json → tvs-rule.json
"""
import collections
import datetime as dt
import glob
import hashlib
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "tornado-proof"))
import judge  # noqa: E402
import prepare  # noqa: E402
import probsevere  # noqa: E402
import proof_draw  # noqa: E402
import radar  # noqa: E402
import run  # noqa: E402
import truth  # noqa: E402

SEED, OLDEST_S, NEAR_KM = 20261226, 10 * 60, 10


def said_tvs(e, d):
    """What the TVS list says on a day, as prepare.py writes it."""
    rows = []
    for x in e[e.tvs].itertuples():
        la, lo = truth.moved(x.lat, x.lon, x.u * prepare.LIST_S, x.v * prepare.LIST_S)
        rows.append((x.t + prepare.LIST_S, la, lo, 1000 * x.u, 1000 * x.v, 1.0, f"{d}/{x.storm}"))
    rows.sort(key=lambda r: (r[0], r[6]))
    return (*(np.array([r[k] for r in rows], float) for k in range(6)), [r[6] for r in rows])


def tvs_marks(work, days, tornadoes, warnings):
    """Every TVS mark: day, time, place, motion, the tornadoes it is right about, under a warning or not."""
    import shapely

    out = []
    for d in days:
        e, b = run.linked(work, d), run.begins(d)
        if not len(e) or not e.tvs.any():
            continue
        q = said_tvs(e, d)
        tor = [x for x in tornadoes if x["t1"] > b - 7200 and x["t0"] < b + 93600]
        war = [w for w in warnings if w["t1"] > b - 7200 and w["t0"] < b + 93600]
        points = judge.path(tor)
        for i in judge.marks(q, 1.0):
            t, la, lo, east, north = (float(x[i]) for x in q[:5])
            if b <= t < b + 86400:
                warned = any(w["t0"] <= t < w["t1"] and shapely.contains_xy(w["area"], lo, la) for w in war)
                out.append({"day": d, "t": t, "lat": la, "lon": lo, "east": east, "north": north, "right": [tor[k]["id"] for k in judge.right(q, i, points)], "warned": bool(warned)})
    return out


def add_probtor(ms):
    """Per mark the highest ProbTor within 10 km in the newest file (None: no file, or no storm near), with and without moving the TVS."""
    utc = sorted({dt.datetime.fromtimestamp(m["t"] - k, dt.timezone.utc).date() for m in ms for k in (0, 1800)})
    with ThreadPoolExecutor(16) as ex:
        fs = sorted((up, t, k) for f in ex.map(probsevere.files, utc) for t, up, k in f)
    ups = np.array([f[0] for f in fs])
    need = collections.defaultdict(list)
    for m in ms:
        # The newest file by its own time among those uploaded by now.
        i = np.searchsorted(ups, m["t"], side="right")
        have = [f for f in fs[max(0, i - 30) : i] if f[1] >= m["t"] - OLDEST_S]
        m["file"] = max(have, key=lambda f: f[1]) if have else None
        m["probtor"] = m["probtor_unmoved"] = None
        m["why"] = "no file" if not have else None
        if have:
            need[m["file"][2]].append(m)

    def look(k):
        import orjson
        import shapely

        try:
            features = orjson.loads(radar.get(f"{probsevere.BUCKET}/{k}").content)["features"]
        except Exception:
            features = []
        if not features:
            # Unreadable, or not a single storm in the whole country: as if it weren't there.
            for m in need[k]:
                m["why"] = "no file"
            return
        rings = []
        for f in features:
            g = f["geometry"]
            r = np.asarray(g["coordinates"][0] if g["type"] == "Polygon" else max((x[0] for x in g["coordinates"]), key=len), float)[:, :2]
            rings.append((float(f["models"]["probtor"]["PROB"]), r))
        for m in need[k]:
            for name, back in (("probtor", m["t"] - m["file"][1]), ("probtor_unmoved", prepare.LIST_S)):
                la, lo = truth.moved(m["lat"], m["lon"], -m["east"] * back / 1000, -m["north"] * back / 1000)
                c, near = np.cos(np.radians(la)), []
                for p, r in rings:
                    x, y = (r[:, 0] - lo) * judge.KM * c, (r[:, 1] - la) * judge.KM
                    if len(r) > 3 and x.min() <= NEAR_KM and x.max() >= -NEAR_KM and y.min() <= NEAR_KM and y.max() >= -NEAR_KM and shapely.Polygon(np.c_[x, y]).distance(shapely.Point(0, 0)) <= NEAR_KM:
                        near.append(p)
                m[name] = max(near, default=None)
            if m["probtor"] is None:
                m["why"] = "no storm near"
            # In a file that is there, no storm near counts like 0%.
            m["probtor"], m["probtor_unmoved"] = m["probtor"] or 0.0, m["probtor_unmoved"] or 0.0

    with ThreadPoolExecutor(24) as ex:
        list(ex.map(look, list(need)))
    for m in ms:
        m["file"] = m["file"] and m["file"][2]
    return ms


def weaker(m, threshold, name="probtor"):
    return not m["warned"] and m[name] is not None and m[name] < threshold


def choose(ms):
    good, wrong = [m for m in ms if m["right"]], [m for m in ms if not m["right"]]
    best = None
    for th in range(1, 101):
        if sum(weaker(m, th) for m in good) > min(1, 0.05 * len(good)):
            break
        best = th, sum(weaker(m, th) for m in wrong) / len(wrong)
    return best


def counts(ms, threshold, days, ef, name="probtor"):
    at, w = {d: i for i, d in enumerate(days)}, judge.draws(days)
    n = np.zeros((4, len(days)))  # marks, right ones; of the strong ones afterwards the same
    for m in ms:
        strong = not weaker(m, threshold, name)
        n[:, at[m["day"]]] += [1, bool(m["right"]), strong, strong and bool(m["right"])]
    a, b, c, d = n.sum(1)
    pct = lambda x, y: round(100 * float(x) / float(y), 1) if y else None
    before, after = judge.share(n[1] @ w, n[0] @ w), judge.share(n[3] @ w, n[2] @ w)
    strength = lambda i: "EF%d" % ef[i] if ef.get(i, -1) >= 0 else "strength unknown"
    by = lambda ids: dict(sorted(collections.Counter(map(strength, ids)).items()))
    low = [m for m in ms if weaker(m, threshold, name)]
    had, left = {i for m in ms for i in m["right"]}, {i for m in ms if not weaker(m, threshold, name) for i in m["right"]}
    return {
        "days": len(days), "marks_a_day": [round(a / len(days), 2), round(c / len(days), 2)], "marks": [int(a), int(c)], "right_marks": [int(b), int(d)],
        "right": [pct(b, a), pct(d, c)], "right_range": [judge.between(before), judge.between(after)], "rise_range": judge.between(after - before),
        "right_of_the_weaker_ones": pct(b - d, a - c), "wrong_marks_weakened": pct((a - b) - (c - d), a - b),
        "right_marks_weakened": [int(b - d), int(b)], "right_marks_weakened_of_100": pct(b - d, b), "range": judge.between(judge.share((n[1] - n[3]) @ w, n[1] @ w)),
        "tornadoes_before": by(had), "tornadoes_with_only_weaker_marks": by(had - left),
        "stayed_strong": {"under a warning": sum(m["warned"] for m in ms), "no file": sum(m["why"] == "no file" and not m["warned"] for m in ms)},
        "weaker_for": {w: [sum(x["why"] == why for x in low), sum(x["why"] == why and bool(x["right"]) for x in low)] for w, why in (("no storm near (marks, right ones)", "no storm near"), ("0% (marks, right ones)", None))},
    }  # fmt: skip


def draw():
    used = json.load(open(f"{HERE}/used-days.json"))
    old = {*used["proof_days"], *used["choice_days"], *used["days_of_the_800_tornadoes"]}
    free = [d for d in open(f"{HERE}/../tornado-proof/free-days.txt").read().split() if d not in old]
    early = [d for d in free if d[:4] in ("2021", "2022")]
    rng = np.random.default_rng(SEED)
    out = {"random_days": sorted(early[i] for i in rng.choice(len(early), 100, replace=False)), "probsevere_3": [d for d in free if d >= "2025-08-06"]}
    return out, set(early), rng


def frozen():
    text = open(f"{HERE}/frozen-tvs-probtor.json", "rb").read()
    if hashlib.sha256(text).hexdigest() != open(f"{HERE}/frozen-tvs-probtor.sha256").read().split()[0]:
        raise SystemExit("not what was frozen")
    return json.loads(text)


def count(work):
    th, days = frozen()["threshold_percent"], json.load(open(f"{HERE}/tvs-rule-days.json"))
    tor, war = prepare.tornadoes(work), prepare.warnings(work)
    ef, pick = {q["id"]: q["ef"] for q in tor}, set(days["tornadoes"])
    drawn = [q for q in tor if q["id"] in pick]
    out, every = {"threshold_percent": th}, {}
    for name, ds, truth_ in (("random_days", days["random_days"], tor), ("drawn_tornadoes", sorted({q["day"] for q in drawn}), drawn), ("probsevere_3", days["probsevere_3"], tor)):
        ms = tvs_marks(work, ds, truth_, war)
        if name == "drawn_tornadoes":
            ms = [m for m in ms if m["right"]]
        every[name] = add_probtor(ms)
        out[name] = counts(ms, th, ds, ef)
        out[name]["without_moving_the_tvs"] = {k: v for k, v in counts(ms, th, ds, ef, "probtor_unmoved").items() if k in ("wrong_marks_weakened", "right_marks_weakened", "right")}
    a, b = out["random_days"], out["drawn_tornadoes"]
    out["limits"] = {
        "1 right marks weakened, random days": {"value": a["right_marks_weakened_of_100"], "met": a["right_marks_weakened_of_100"] <= 5},
        "2 right marks weakened, 800 tornadoes": {"value": b["right_marks_weakened_of_100"], "range": b["range"], "met": b["right_marks_weakened_of_100"] <= 5 and b["range"][1] <= 7},
        "3 wrong marks weakened": {"value": a["wrong_marks_weakened"], "rise_range": a["rise_range"], "met": a["wrong_marks_weakened"] >= 100 / 3 and a["rise_range"][0] > 0},
    }
    out["holds"] = all(x["met"] for x in out["limits"].values())
    json.dump(out, open(f"{HERE}/tvs-rule.json", "w"), indent=1)
    return out, every


if __name__ == "__main__":
    what, *a = sys.argv[1:]
    if what == "draw":
        out, early, rng = draw()
        tor = [q for q in prepare.tornadoes(a[0]) if q["day"] in early]
        out["tornadoes"] = [tor[i]["id"] for i in sorted(rng.choice(len(tor), 800, replace=False).tolist())]
        out["of"] = len(tor)
        out["days_of_the_tornadoes"] = sorted({q["day"] for q in tor if q["id"] in set(out["tornadoes"])})
        json.dump(out, open(f"{HERE}/tvs-rule-days.json", "w"), indent=1)
        print({k: len(v) if isinstance(v, list) else v for k, v in out.items()})
    elif what == "lists":
        d = json.load(open(f"{HERE}/tvs-rule-days.json"))
        days = sorted({*d["random_days"], *d["probsevere_3"], *d["days_of_the_tornadoes"]})
        prepare.sources(a[0], days)
        for i, x in enumerate(days):
            for k in range(6):
                try:
                    run.cells(a[0], x)
                    run.linked(a[0], x)
                    break
                except Exception as e:
                    print(x, type(e).__name__, flush=True)
                    time.sleep(15 * (k + 1))
            if i % 25 == 0:
                print(i, "/", len(days), x, time.strftime("%H:%M:%S"), flush=True)
        print("done", len(glob.glob(f"{a[0]}/st/*.parquet")), "days", flush=True)
    else:
        print(json.dumps(count(a[0])[0], indent=1))
