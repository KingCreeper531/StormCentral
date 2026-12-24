"""
Described after the quick stop, on the open days only: ranges, which tornadoes were lost, and what a higher threshold of ProbTor
would have done at the same number of marks. Nothing here was planned beforehand and none of it is a test.

  python after.py <judge work folder> <level-days.txt> <scans folder> <out.json>
"""
import json
import sys

import numpy as np
import shapely

import check
import judge
import prepare


def day_counts(d, v, th, tor, pts):
    """Marks, right marks and the first right mark of each tornado found."""
    b, q = prepare.run.begins(d), judge.table(v)
    n = good = 0
    found = {}
    for i in judge.marks(q, th):
        r = judge.right(q, i, pts)
        if b <= q[0][i] < b + 86400:
            n, good = n + 1, good + bool(r)
        for x in r:
            if tor[x]["day"] == d:
                found[tor[x]["id"]] = min(found.get(tor[x]["id"], np.inf), q[0][i])
    return n, good, found


if __name__ == "__main__":
    work, listed, scans, to = sys.argv[1:5]
    days, tor, war = open(listed).read().split(), prepare.tornadoes(work), prepare.warnings(work)
    w, out = judge.draws(days), {}
    for heights in ("low", "all"):
        data = []
        for d in days:
            b, v = prepare.run.begins(d), check.values(work, d, scans, heights)
            v = v[v.source == "probtor_listed"]
            near = [q for q in tor if q["t1"] > b - 7200 and q["t0"] < b + 93600]
            data.append((d, v, near, judge.path(near)))
        run = lambda th, level=None: [day_counts(d, v if level is None else v[v.rotation.isna() | (v.rotation >= level)], th, near, p) for d, v, near, p in data]
        ths = list(range(30, 81, 2))
        raised, info = {t: run(t) for t in ths}, {q["id"]: q for q in tor}
        base = raised[30]
        N, G = (np.array([x[k] for x in base], float) for k in (0, 1))
        for level in (10, 12, 14, 15):
            now = run(30, level)
            n, g = (np.array([x[k] for x in now], float) for k in (0, 1))
            f0, f1 = [x[2] for x in base], [x[2] for x in now]
            lost_day = np.array([len(set(a) - set(b)) for a, b in zip(f0, f1)], float)
            had = np.array([len(a) for a in f0], float)
            lost = [info[i] | {"seen": a[i]} for a, b in zip(f0, f1) for i in a if i not in b]
            free = lambda q: not any(x["t0"] <= q["t0"] < x["t1"] and shapely.contains_xy(x["area"], q["lon"], q["lat"]) for x in war)
            new = np.array([d >= "2025-08-06" for d in days])
            # ProbTor's threshold at the same number of marks, in between two thresholds.
            m = np.array([sum(x[0] for x in raised[t]) for t in ths], float)
            k = int(np.flatnonzero(m >= n.sum())[-1])
            f = (m[k] - n.sum()) / (m[k] - m[k + 1])
            get = lambda t, c: np.array([x[c] if c < 2 else len(x[2]) for x in raised[t]], float)
            mix = lambda c: get(ths[k], c) * (1 - f) + get(ths[k + 1], c) * f
            diff, fdiff = g - mix(1), np.array([len(x) for x in f1], float) - mix(2)
            W = lambda a: judge.between(100 * a)
            out[f"{heights} {level}"] = dict(
                wrong_less=round(100 * (1 - (n - g).sum() / (N - G).sum()), 1), wrong_less_range=W(1 - ((n - g) @ w) / ((N - G) @ w)),
                lost=len(lost), of=int(had.sum()), lost_of_100_range=W((lost_day @ w) / (had @ w)),
                lost_ef2=sum(q["ef"] >= 2 for q in lost), of_ef2=sum(info[i]["ef"] >= 2 for a in f0 for i in a),
                lost_unwarned_at_start=sum(free(q) for q in lost), of_unwarned=sum(free(info[i]) for a in f0 for i in a),
                since_2025_08=dict(days=int(new.sum()), wrong_less=round(100 * (1 - (n - g)[new].sum() / (N - G)[new].sum()), 1), lost=int(lost_day[new].sum()), of=int(had[new].sum())),
                threshold_same_marks=round(ths[k] + 2 * f, 1), right=[int(g.sum()), round(float(mix(1).sum()), 1)], right_difference_range=[round(float(x), 1) for x in np.percentile(diff @ w, [5, 95])],
                found=[int(sum(map(len, f1))), round(float(mix(2).sum()), 1)], found_difference_range=[round(float(x), 1) for x in np.percentile(fdiff @ w, [5, 95])],
            )  # fmt: skip
            print(heights, level, json.dumps(out[f"{heights} {level}"]), flush=True)
    json.dump(out, open(to, "w"), indent=1)
