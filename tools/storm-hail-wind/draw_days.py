"""
Which free days are read, and in what order → days.txt.  python draw_days.py

By chance within each half of a year, without a look at what happened on them: two days of April to September for every
one of October to March, because hail and wind come mostly then. A day's weight (how many free days it stands for) makes up for it.
All days of ProbSevere 3 come first, then the days of 2023 for which NOAA's makers published version 3's inputs (v3-days-2023.txt).

check-days.txt: a part of the first 440 set aside before any result, as my own check: no idea, setting or level is chosen by them.
"""
import collections
import os

import numpy as np

import reports as R

NEW = "2025-08-06"
OLD = open(os.path.join(R.HERE, "v3-days-2023.txt")).read().split()
kind = lambda d: "new" if d >= NEW else "published" if d in OLD else d[:4] + ("warm" if "04" <= d[5:7] <= "09" else "cold")


def weights(days):
    every, have = (collections.Counter(map(kind, x)) for x in (usable(), days))
    return {d: every[kind(d)] / have[kind(d)] for d in days}


def usable():
    return sorted(d for d in R.free() if d >= "2021")


if __name__ == "__main__":
    rng, groups = np.random.default_rng(20261224), collections.defaultdict(list)
    for d in usable():
        groups[kind(d)].append(d)
    first = groups.pop("new") + groups.pop("published")
    last = [str(d) for k in ("2023cold", "2023warm") for d in rng.permutation(groups.pop(k, []))]
    order = {k: list(rng.permutation(v)) for k, v in sorted(groups.items())}
    out = []
    while any(order.values()):
        for k in order:
            n = 2 if k.endswith("warm") else 1
            out += order[k][:n]
            order[k] = order[k][n:]
    with open(os.path.join(R.HERE, "days.txt"), "w") as f:
        f.write("\n".join(map(str, [*first, *out, *last])) + "\n")
    out = [str(d) for d in (*first, *out, *last)]
    pick = lambda x, n: sorted(map(str, np.random.default_rng(7).choice(x, n, replace=False)))
    seen = {"2025-08-08", "2025-08-09", "2023-06-15", "2023-06-16"}  # used to try out the code
    check = pick([d for d in out[:440] if kind(d) == "new" and d not in seen], 24) + pick(OLD[:-1], 30) + pick([d for d in out[:440] if kind(d) not in ("new", "published")], 40)
    with open(os.path.join(R.HERE, "check-days.txt"), "w") as f:
        f.write("\n".join(sorted(set(check) - seen)) + "\n")
    print(len(first), len(out), len(last), {k: len(v) for k, v in groups.items()})
