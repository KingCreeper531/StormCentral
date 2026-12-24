"""
Ideas against each other and against ProbTor, with the common judge's marks and rules (../tornado-proof/judge.py).

  python rounds.py ideas <work> <scores.parquet> [scores.parquet…]    all days scored, each with its weight; the first one is the base
  python rounds.py judge <work> <judge's work> <scores.parquet>       the compare days that are there, against ProbTor and TVS
"""
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "../tornado-proof")]
import judge as J  # noqa: E402

import places  # noqa: E402

RANGE = float(os.environ.get("RANGE", 90))  # of 100; GAIN.md asks for 99 with 10,000 draws or more
if "DRAWS" in os.environ:
    J.DRAWS = int(os.environ["DRAWS"])

GOALS = (2, 4, 7, 13, 20)
LOW, HIGH = (100 - RANGE) / 2, (100 + RANGE) / 2
KEEP = 60  # marks a day kept at the lowest threshold, about


def cut(q, days):
    """Only the rows that could make a mark at any threshold of interest (each mark covers some 5 rows and more)."""
    n = KEEP * days * 6
    return q if len(q) <= n else q[q.score >= np.partition(q.score.to_numpy(), -n)[-n]]


def counted(a):
    """Per threshold: marks, right, right with the tornado still 10 minutes or more away, tornadoes found, of EF2 and stronger."""
    day, q, grid, tor = a
    b, x, points = places.O.begins(day), J.table(q), J.path(tor)
    out, seen = np.zeros((5, len(grid))), {}
    for k, h in enumerate(grid):
        found = set()
        for i in J.marks(x, h):
            if i not in seen:
                seen[i] = J.right(x, i, points)
            r, t = seen[i], x[0][i]
            if b <= t < b + 86400:
                out[0, k] += 1
                out[1, k] += bool(r)
                out[2, k] += bool(r) and min(tor[j]["t0"] for j in r) - t >= 600
            found |= {j for j in r if tor[j]["day"] == day}
        out[3, k], out[4, k] = len(found), sum(tor[j]["ef"] >= 2 for j in found)
    return out


def ideas(work, files):
    tor = places.O.tornadoes(work)
    res = {}
    for f in files:
        q = pd.read_parquet(f)
        w = pd.read_json(f.replace(".parquet", ".days.json"), typ="series", convert_axes=False).sort_index()
        days = list(w.index)
        q = cut(q, len(days))
        grid = np.quantile(q.score, np.r_[np.linspace(0, 0.9, 25), np.linspace(0.91, 0.999, 25)])
        by, none = dict(tuple(q.groupby("day"))), q[:0]
        near = lambda d: [x for x in tor if abs(x["t0"] - places.O.begins(d) - 43200) < 54000]
        with Pool(int(os.environ.get("PROCESSES", 4))) as p:
            n = np.stack(p.map(counted, [(d, by.get(d, none), grid, near(d)) for d in days], chunksize=4), 2)
        all_ = np.array([[sum(x["day"] == d and x["ef"] >= e for x in near(d)) for d in days] for e in (-9, 2)], float)
        res[f] = days, w.to_numpy(float), n, all_
    big = np.argsort(-all_[0])[:3]
    for without in (None, big):
        show(res, without)


def show(res, without):
    days, _, _, all_ = next(iter(res.values()))
    if without is not None:
        print("\nWithout the three biggest days:", ", ".join(f"{days[k]} ({int(all_[0][k])})" for k in without))
        rest = np.setdiff1d(np.arange(len(days)), without)
        res = {f: ([days[k] for k in rest], w[rest], n[..., rest], a[:, rest]) for f, (_, w, n, a) in res.items()}
        days, _, _, all_ = next(iter(res.values()))
    first = None
    print(f"{len(days)} days, {int(all_[0].sum())} tornadoes, {int(all_[1].sum())} of EF2 and stronger; right/early of 100 (early: 10 minutes or more before it begins), found of 100")
    for f, (days, w, n, all_) in res.items():
        draws = J.draws(days)  # days × draws
        W = np.c_[w[:, None], draws * w[:, None]]
        m = n @ W / W.sum(0)  # what × threshold × draw, per day
        line, right = [], {}
        for g in GOALS:
            k = np.array([np.interp(-g, -m[0, :, j], np.arange(m.shape[1])) for j in range(m.shape[2])])
            at = lambda i: np.array([np.interp(k[j], np.arange(m.shape[1]), m[i, :, j]) for j in range(m.shape[2])])
            r, e, a = at(1), at(2), at(3)
            right[g] = r
            total = (all_[0] @ W) / W.sum(0)
            line.append(f"{g}: {100 * r[0] / g:4.1f} [{100 * np.percentile(r[1:], LOW) / g:.0f}-{100 * np.percentile(r[1:], HIGH) / g:.0f}]/{100 * e[0] / g:4.1f} f{100 * a[0] / total[0]:4.1f}" + ("" if first is None else f" ({100 * (r[0] - first[g][0]) / g:+.1f} [{', '.join(f'{v:+.1f}' for v in np.percentile(100 * (r[1:] - first[g][1:]) / g, [LOW, HIGH]))}])"))
        first = first or right
        print(f"{os.path.basename(f)[:-8]:14s}", "  ".join(line), flush=True)


def against(work, judges, file):
    days = [d for d in open(os.path.join(HERE, "../tornado-proof/compare-days.txt")).read().split() if J.prepare.made(judges, d)]
    q = pd.read_parquet(file)
    days = sorted(set(days) & set(pd.read_json(file.replace(".parquet", ".days.json"), typ="series", convert_axes=False).index))
    q = cut(q[q.day.isin(days)], len(days))
    r = J.Judged(judges, days, q[["day", "t", "lat", "lon", "east", "north", "score", "id"]], {"strong": float(q.score.median())})
    every, big = np.ones(len(days)), int(np.argmax(r.all))
    rest = every.copy()
    rest[big] = 0
    print(f"{len(days)} compare days, {int(r.all.sum())} tornadoes, {int(r.strong.sum())} of EF2 and stronger; biggest {days[big]} with {int(r.all[big])}")
    for g in GOALS:
        k = int(np.argmin(abs(r.n["mine"][0].sum(1) - g * len(days))))
        x = r.row("mine", k, every)
        print(f"\nlevel {r.grid[k]:.3f}: {x['marks_a_day']} marks a day, right {x['right']} {x['right_range']}, found {x['found']}, EF2+ {x['ef2']}, ahead {x['minutes_ahead']} min, before or without a warning {x['right_marks_before_or_without_a_warning']}")
        for s in ("probtor", "probtor_listed", "tvs"):
            a, b = r.against(k, s, every), r.against(k, s, rest)
            if s != "tvs" or g == GOALS[0]:
                print(f"   {J.NAMES[s]:24s} right marks {a['right_marks']} of {a['marks'][0]:.0f}; a day {a['difference_a_day']} {a['range']}, without the biggest day {b['difference_a_day']} {b['range']}{'' if a['comparable'] else ' (not comparable)'}")


if __name__ == "__main__":
    kind, work, *more = sys.argv[1:]
    ideas(work, more) if kind == "ideas" else against(work, *more)
