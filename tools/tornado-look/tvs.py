"""
The second question (RULES-TVS.md): TVS marks with a low network score, before and after they are lowered.

  python tvs.py <work>     counts the proof days → proof-tvs.json (needs frozen-tvs.json)
"""
import collections
import hashlib
import json
import os
import sys

import numpy as np

import result
import score

HERE = os.path.dirname(os.path.abspath(__file__))
TRIED = np.round(np.r_[np.arange(0.001, 0.0201, 0.001), result.THRESHOLDS[1:]], 3)
NONE = -1.0  # a scan without a score


def with_gaps(net, cells):
    """The scores with NONE where there is none, so that "no score" isn't taken for a low one."""
    return {c: net.get(c, NONE) for c in cells}


def tvs_marks(cases, warnings, begins):
    """Every TVS mark of the days: day, right tornadoes, the network's score then (NONE without), under a warning or not."""
    import shapely

    out = []
    for c in cases:
        for t in score.marks(c.tvs, 1):
            if not begins[c.day] <= t < begins[c.day] + 86400:
                continue
            n = c.network
            k = np.flatnonzero((n[:, 0] <= t + score.CALC_S) & (n[:, 0] >= t + score.CALC_S - score.PAIR_S) & (n[:, 1] >= 0))
            la, lo = c.storm.place([t])
            warned = any(w["t0"] <= t < w["t1"] and shapely.contains_xy(w["area"], lo[0], la[0]) for w in warnings)
            out.append({"day": c.day, "t": t, "right": c.right(t) if c.hits else [], "score": float(n[k[-1], 1]) if len(k) else NONE, "warned": bool(warned)})
    return out


def lowered(m, threshold):
    return not m["warned"] and 0 <= m["score"] < threshold


def counts(ms, threshold, days, tornadoes):
    """Before and after, with ranges over whole days."""
    at, w = {d: i for i, d in enumerate(days)}, score.draws(len(days)).T
    n = np.zeros((4, len(days)))  # marks, right; both after
    for m in ms:
        n[:, at[m["day"]]] += np.array([1, bool(m["right"]), 1, bool(m["right"])]) * [1, 1, not lowered(m, threshold), not lowered(m, threshold)]
    a, b, c, d = n.sum(1)
    before, after = score.share(n[1] @ w, n[0] @ w), score.share(n[3] @ w, n[2] @ w)
    ef = {q["id"]: q["ef"] for q in tornadoes}
    name = lambda i: "EF%d" % ef[i] if ef.get(i, -1) >= 0 else "strength unknown"
    lost = [m for m in ms if m["right"] and lowered(m, threshold)]
    had, left = ({i for m in ms if ok(m) for i in m["right"] if i in ef} for ok in (lambda m: True, lambda m: not lowered(m, threshold)))
    by = lambda ids: dict(sorted(collections.Counter(map(name, ids)).items()))
    pct = lambda x, y: round(float(score.share(x, y)), 1)
    return {
        "marks_a_day": [round(a / len(days), 2), round(c / len(days), 2)], "marks": [int(a), int(c)], "right_marks": [int(b), int(d)],
        "right": [pct(b, a), pct(d, c)], "right_range": [score.between(before), score.between(after)],
        "difference": round(pct(d, c) - pct(b, a), 1), "difference_range": score.between(after - before),
        "wrong_marks_lowered": pct((a - b) - (c - d), a - b), "right_marks_lost": [len(lost), int(b)], "right_marks_lost_of_100": pct(len(lost), b),
        "lost_marks_by_strength": by([max(m["right"], key=lambda i: ef.get(i, -1)) for m in lost]),
        "tornadoes_before": by(had), "tornadoes_lost": by(had - left),
        "stayed_without_a_score": sum(m["score"] < 0 and not m["warned"] for m in ms), "stayed_under_a_warning": sum(m["warned"] for m in ms),
    }  # fmt: skip


def choose(ms):
    """The highest threshold that loses at most 5 of 100 right marks and at most one."""
    right, wrong = [m for m in ms if m["right"]], [m for m in ms if not m["right"]]
    best = None
    for th in TRIED:
        lost = sum(lowered(m, th) for m in right)
        if lost > min(1, 0.05 * len(right)):
            break
        best = float(th), lost, sum(lowered(m, th) for m in wrong) / len(wrong)
    return best


def verdict(random, drawn):
    return {
        "1 right marks lost, random days": {"value": random["right_marks_lost_of_100"], "met": random["right_marks_lost_of_100"] <= 5},
        "2 right marks lost, drawn tornadoes": {"value": drawn["right_marks_lost_of_100"], "met": drawn["right_marks_lost_of_100"] <= 5},
        "3 wrong marks lowered": {"value": random["wrong_marks_lowered"], "range_of_the_rise": random["difference_range"], "met": random["wrong_marks_lowered"] >= 100 / 3 and random["difference_range"][0] > 0},
    }


def frozen():
    text = open(os.path.join(HERE, "frozen-tvs.json"), "rb").read()
    if hashlib.sha256(text).hexdigest() != open(os.path.join(HERE, "frozen-tvs.sha256")).read().split()[0]:
        raise SystemExit("frozen-tvs.json isn't what was frozen")
    return json.loads(text)


def count(work):
    import proof
    import proof_draw
    import run

    th = frozen()["threshold"]
    tor, pick, random, days = proof.load(work)
    war, js, net = proof.warnings(work), *proof.scored(work)[:2]
    begins = {d: run.begins(d) for d in days}
    net = with_gaps(net, [c[0] for j in js for c in j["cells"]])
    out = {}
    for name, ds, full, truth in (("random_days", random, random, tor), ("drawn_tornadoes", sorted({q["day"] for q in pick}), [], pick)):
        es = proof.storms_of(work, ds, full, pick)
        ms = tvs_marks(run.cases(es, js, net, {}, truth, war), war, begins)
        if name == "drawn_tornadoes":
            ms = [m for m in ms if m["right"]]
        out[name] = counts(ms, th, ds, truth)
    out["drawn_tornadoes"] = {k: v for k, v in out["drawn_tornadoes"].items() if k in ("right_marks_lost", "right_marks_lost_of_100", "lost_marks_by_strength", "tornadoes_before", "tornadoes_lost")}
    out["verdict"] = verdict(out["random_days"], out["drawn_tornadoes"])
    json.dump(out, open(os.path.join(HERE, "proof-tvs.json"), "w"), indent=1, default=proof.plain)
    return out


if __name__ == "__main__":
    print(json.dumps(count(sys.argv[1]), indent=1, default=str))
