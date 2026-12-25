"""
How far ahead of a second opponent does a candidate have to be, so that one proof block shows it? (TORP.md)

  python second_opponent.py <work> <days.txt> <said.parquet> [marks a day, 2.93] [--listed]

Stand-ins for the opponent: the candidate's own chances with errors added, one draw per storm. So they know less and often disagree,
as another program would. Then made-up blocks of 170 days as in made_up_blocks.py; the levels stay as set on all days.
"""
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import gain
import judge as J
import prepare

BLOCKS, DAYS, INNER = 1500, 170, 1000
ERRORS = [(sd, seed) for sd in (0.5, 1, 1.5, 2, 3) for seed in (1, 2)]


def one(job):
    q, days, tor, war, goal, listed, (sd, seed) = job
    p = q.score.clip(1e-5, 1 - 1e-5)
    storms, k = np.unique((q.day + "/" + q.id).to_numpy(str), return_inverse=True)
    x = q.assign(score=np.log(p / (1 - p)) + np.random.default_rng(seed).normal(0, sd, len(storms))[k])
    x = x[x.score >= x.score.quantile(0.5)]  # lower ones are far from any level
    return gain.count(J.at_tornado(x) if listed else x, days, tor, war, goal)[0]["right"]


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if x != "--listed"]
    work, days, q, goal = a[0], sorted(set(open(a[1]).read().split())), pd.read_parquet(a[2]), float(a[3]) if len(a) > 3 else 2.93
    q["day"] = q.day.astype(str)
    q = q[q.day.isin(set(days))].assign(id=lambda x: x.id.astype(object).fillna("").astype(str), t=lambda x: x.t.astype(float))
    b = q.day.map(prepare.run.begins)
    q = q[(q.t >= b - 2700) & (q.t <= b + 86400 + 1800)].reset_index(drop=True)
    rest = (q, days, prepare.tornadoes(work), prepare.warnings(work), goal, "--listed" in sys.argv)
    with Pool(4) as p:
        mine, *others = p.map(one, [(*rest, e) for e in [(0, 0), *ERRORS]], chunksize=1)
    runs, which = np.unique([pd.Timestamp(d).toordinal() // J.BLOCK_DAYS for d in days], return_inverse=True)
    size, rng, blocks = np.bincount(which), np.random.default_rng(5), []
    for _ in range(BLOCKS):
        pick, n = [], 0
        while n < DAYS:
            pick.append(int(rng.integers(len(runs))))
            n += size[pick[-1]]
        blocks.append(pick)
    print(f"candidate: {mine.sum():.0f} right marks on {len(days)} days")
    for (sd, seed), r in zip(ERRORS, others):
        d, above = np.bincount(which, mine - r), np.zeros(3)
        for pick in blocks:
            above += np.percentile(rng.choice(d[pick], (INNER, len(pick))).sum(1), [5, 2.5, 0.5]) > 0
        print(f"errors {sd}, draw {seed}: opponent {r.sum():.0f} right = {100 * r.sum() / mine.sum():.0f} of 100 of the candidate's; of 100 made-up blocks the range is above zero in {100 * above[0] / BLOCKS:.0f} (90%), {100 * above[1] / BLOCKS:.0f} (95%), {100 * above[2] / BLOCKS:.0f} (99%)")
