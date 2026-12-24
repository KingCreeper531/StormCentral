"""
A second look (RULES-TVS-PROBTOR.md): TVS marks with a low ProbTor, before and after they are lowered. No network.

  python tvs_probtor.py <work>     the days of the proof, with the threshold in choice-days-tvs-probtor.json → second-look-tvs-probtor.json
"""
import bisect
import glob
import json
import os
import sys

import score
import tvs

HERE = os.path.dirname(os.path.abspath(__file__))
OLDEST_S = 10 * 60


def by_storm(pairs):
    """pairs: (jobs, folder with their results). Storm → [(upload, ProbTor)], 0 where no object was near; files that couldn't be read are left out."""
    out = {}
    for js, folder in pairs:
        got = {}
        for f in glob.glob(f"{folder}/*.jsonl"):
            for line in open(f):
                r = json.loads(line)
                if "p" in r:
                    got[r["key"]] = r["p"]
        for j in js:
            if j["key"] in got:
                for s in j["storms"]:
                    out.setdefault(s, []).append((j["up"], got[j["key"]].get(s, 0.0)))
    return {s: sorted(x) for s, x in out.items()}


def tvs_marks(cases, names, probtor, warnings, begins):
    """As tvs.tvs_marks, with ProbTor as the score. names: the storm's name of each case."""
    import shapely

    out = []
    for c, name in zip(cases, names):
        have = probtor.get(name, [])
        for t in score.marks(c.tvs, 1):
            if not begins[c.day] <= t < begins[c.day] + 86400:
                continue
            i = bisect.bisect_right(have, (t, float("inf"))) - 1
            value = have[i][1] if i >= 0 and have[i][0] >= t - OLDEST_S else tvs.NONE
            la, lo = c.storm.place([t])
            warned = any(w["t0"] <= t < w["t1"] and shapely.contains_xy(w["area"], lo[0], la[0]) for w in warnings)
            out.append({"day": c.day, "t": t, "right": c.right(t) if c.hits else [], "score": value, "warned": bool(warned)})
    return out


def names(es):
    """The storms in the order in which run.cases gives them."""
    return [f"{d}/{k}" for d, e in es.items() for k in sorted(e.storm.unique())]


def choose(ms):
    right, wrong = [m for m in ms if m["right"]], [m for m in ms if not m["right"]]
    best = None
    for th in range(1, 101):
        if sum(tvs.lowered(m, th) for m in right) > min(1, 0.05 * len(right)):
            break
        best = th, sum(tvs.lowered(m, th) for m in wrong) / len(wrong)
    return best


def count(work):
    import proof
    import run

    th = json.load(open(os.path.join(HERE, "choice-days-tvs-probtor.json")))["threshold"]
    tor, pick, random, days = proof.load(work)
    war, js = proof.warnings(work), proof.scored(work)[0]
    begins = {d: run.begins(d) for d in days}
    ps = by_storm((json.load(open(o)), o[:-5]) for o in sorted(glob.glob(f"{work}/ps??.json")))
    out = {"threshold": th}
    for name, ds, full, truth in (("random_days", random, random, tor), ("drawn_tornadoes", sorted({q["day"] for q in pick}), [], pick)):
        es = proof.storms_of(work, ds, full, pick)
        ms = tvs_marks(run.cases(es, js, {}, {}, truth, war), names(es), ps, war, begins)
        if name == "drawn_tornadoes":
            ms = [m for m in ms if m["right"]]
        out[name] = tvs.counts(ms, th, ds, truth)
    keep = ("right_marks_lost", "right_marks_lost_of_100", "lost_marks_by_strength", "tornadoes_before", "tornadoes_lost")
    out["drawn_tornadoes"] = {k: out["drawn_tornadoes"][k] for k in keep}
    out["limits"] = tvs.verdict(out["random_days"], out["drawn_tornadoes"])
    json.dump(out, open(os.path.join(HERE, "second-look-tvs-probtor.json"), "w"), indent=1, default=proof.plain)
    return out


if __name__ == "__main__":
    print(json.dumps(count(sys.argv[1]), indent=1, default=str))
