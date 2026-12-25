"""
Which level would meet the four limits in a proof block? Made-up blocks, drawn from open days.

  python made_up_blocks.py <work> <days.txt> <said.parquet> <level> [<level>…] [--listed]

<work> as for judge.py; every day in <said> has to be scored by a model that hasn't learned from it. A made-up block is 170 days, runs of
5 days drawn with putting back; the 90% ranges of the limits are worked out anew inside each one. TVS isn't counted: every version
so far is far ahead of it.
"""
import sys

import numpy as np
import pandas as pd

import judge as J
import prepare

BLOCKS, DAYS, INNER = 3000, 170, 200


def at_same_marks(n, there, k, base, w):
    """Right marks per day of a base (ProbTor) at as many marks as the candidate makes in this made-up block."""
    goal, m = (n[0, k] * there) @ w, (base[0] * there) @ w
    at = np.flatnonzero(m >= goal)
    if not len(at):
        return None
    a, b = at[-1], min(at[-1] + 1, len(m) - 1)
    f = 0 if m[a] == m[b] else (m[a] - goal) / (m[a] - m[b])
    return base[1, a] * (1 - f) + base[1, b] * f


def passed(r, levels, seed=11):
    runs, which = np.unique([pd.Timestamp(d).toordinal() // J.BLOCK_DAYS for d in r.days], return_inverse=True)
    size, rng = np.bincount(which), np.random.default_rng(seed)
    mine, there = r.n["mine"], r.there
    out = {g: np.zeros((BLOCKS, 4), bool) for g in levels}
    for x in range(BLOCKS):
        pick, days = [], 0
        while days < DAYS:
            pick.append(int(rng.integers(len(runs))))
            days += size[pick[-1]]
        w = np.bincount(pick, minlength=len(runs))[which].astype(float)
        many = np.zeros((len(runs), INNER))
        for j, p in enumerate(rng.choice(pick, (INNER, len(pick)))):
            many[:, j] = np.bincount(p, minlength=len(runs))
        many = many[which]
        for g in levels:
            k = r.level(g)
            marks, right, found, strong = (mine[i, k] @ w for i in range(4))
            share = np.nanpercentile((mine[1, k] @ many) / np.maximum(mine[0, k] @ many, 1), 5)
            ahead = []
            for s in ("probtor_listed", "probtor"):
                b = at_same_marks(mine, there, k, r.n[s], w)
                ahead.append(b is None or np.percentile((mine[1, k] * there - b * there) @ many, 5) > 0)
            early = r.early["mine"][:, k] @ w
            out[g][x] = right >= 0.25 * marks and share >= 0.18, found >= 0.2 * (r.all @ w) and strong >= 0.4 * (r.strong @ w), all(ahead), early[0] >= 0.1 * early[1]
    return out


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if x != "--listed"]
    work, days, q, levels = a[0], sorted(set(open(a[1]).read().split())), pd.read_parquet(a[2]), {x: float(x) for x in a[3:]}
    q["day"] = q.day.astype(str)
    q = q[q.day.isin(set(days)) & (q.score >= 0.5 * min(levels.values()))].assign(id=lambda x: x.id.astype(str))
    b = q.day.map(prepare.run.begins)
    q = q[(q.t >= b - 2700) & (q.t <= b + 86400 + 1800)]
    r = J.Judged(work, days, J.at_tornado(q) if "--listed" in sys.argv else q, levels)
    res = passed(r, levels)
    for g, v in res.items():
        x = r.row("mine", r.level(g), np.ones(len(days)))
        print(f"level {g}: {x['marks_a_day']} a day, right {x['right']}, found {x['found']} | of 100 made-up blocks {100 * v.all(1).mean():.0f} meet all four; right {100 * v[:, 0].mean():.0f}, found {100 * v[:, 1].mean():.0f}, ahead of ProbTor {100 * v[:, 2].mean():.0f}, early {100 * v[:, 3].mean():.0f}")
