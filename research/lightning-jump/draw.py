"""Draw the days, once, from the calendar and the number of tornadoes alone (no lightning, no radar).

Five-day blocks from 2020-10-15 on are open (a third) or closed (two thirds). Within each part, days are drawn by how
many tornadoes began on them (12 to 12 UTC), with a known chance, so a weight of 1/chance gives back whole random days.
"""
import datetime as dt
import glob
import json
import sys

import numpy as np

import truth

SEED = 20261224
FIRST, LAST = dt.date(2020, 10, 15), dt.date(2026, 8, 31)
STRATA = [(0, 0), (1, 4), (5, 14), (15, 9999)]
WANT = {"open": [16, 16, 16, 30], "closed": [50, 50, 60, 999]}

if __name__ == "__main__":
    tor = truth.tornadoes(sorted(glob.glob(sys.argv[1] + "/StormEvents_details*.csv.gz")))
    n = {}
    for t in tor:
        d = dt.datetime.fromtimestamp(t["t0"] - 43200, dt.timezone.utc).date()
        n[d] = n.get(d, 0) + 1
    days = [FIRST + dt.timedelta(i) for i in range((LAST - FIRST).days + 1)]
    rng = np.random.default_rng(SEED)
    blocks = (len(days) + 4) // 5
    is_open = np.zeros(blocks, bool)
    is_open[rng.permutation(blocks)[: round(blocks / 3)]] = True
    used = json.load(open(sys.argv[2]))
    used = set(used["choice_days"]) | set(used["proof_days"])
    out = []
    for part in ("open", "closed"):
        for s, (a, b) in enumerate(STRATA):
            pool = [i for i, d in enumerate(days) if a <= n.get(d, 0) <= b and is_open[i // 5] == (part == "open")]
            pick = rng.permutation(len(pool))[: WANT[part][s]]
            for order, j in enumerate(pick):
                i = pool[j]
                out.append({"day": str(days[i]), "part": part, "block": i // 5, "stratum": s, "tornadoes": n.get(days[i], 0),
                            "weight": len(pool) / len(pick), "order": order, "used_before": str(days[i]) in used})
            print(part, s, len(pool), len(pick), sum(n.get(days[pool[j]], 0) for j in pick))
    json.dump({"seed": SEED, "first": str(FIRST), "last": str(LAST), "strata": STRATA, "days": out}, open("days.json", "w"), indent=0)
