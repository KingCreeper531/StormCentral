"""
Draws the closed days before anything else is looked at.

A day runs from 12 to 12 UTC. A candidate day has a report of 2 inches or more and at least two of 1 to 1.5 (Storm Prediction
Center, August 2014 to 2025: before that there's no HRRR). A spell is candidate days in a row; runs over 7 days are cut
at the inner day with the fewest hail reports. Half of the spells of each year are closed.

  python split.py            python split.py 2026   (all closed, January 1 to December 15)
"""
import hashlib
import json
import sys

import numpy as np
import pandas as pd

from where import HERE, RAW

SEED = 20261224


def days():
    s = pd.read_csv(f"{RAW}/spc/1955-2025_hail.csv", low_memory=False)
    s = s[s.yr >= 2014]
    t = pd.to_datetime(s.date + " " + s.time) + pd.Timedelta(hours=6)
    s = s.assign(day=(t - pd.Timedelta(hours=12)).dt.strftime("%Y-%m-%d"))
    s = s[(s.day >= "2014-08-01") & (s.day <= "2025-12-31")]
    g = s.assign(big=s.mag >= 2, small=(s.mag >= 1) & (s.mag <= 1.5)).groupby("day")[["big", "small"]].sum().join(s.groupby("day").size().rename("n"))
    return g[(g.big >= 1) & (g.small >= 2)].n


def cut(run, n):
    if len(run) <= 7:
        return [run]
    k = min(range(1, len(run) - 1), key=lambda i: (n[run[i]], i))
    return cut(run[:k], n) + cut(run[k:], n)  # the quiet day opens the second part


def days26():
    """2026, all closed: the same rule, from Iowa State's reports and NOAA's Storm Events (to August; the yearly file isn't out)."""
    from storms import reports

    r = reports()
    r = r[(r.t >= pd.Timestamp("2026-01-01 12:00").timestamp()) & (r.t < pd.Timestamp("2026-12-16 12:00").timestamp())]
    r = r.assign(day=pd.to_datetime(r.t - 43200, unit="s").dt.strftime("%Y-%m-%d"))
    g = r.assign(big=r.mag >= 2, small=(r.mag >= 1) & (r.mag <= 1.5)).groupby("day")[["big", "small"]].sum().join(r.groupby("day").size().rename("n"))
    return g[(g.big >= 1) & (g.small >= 2)].n


def runs_of(n):
    d = list(n.index)
    runs = [[d[0]]]
    for a, b in zip(d, d[1:]):
        if pd.Timestamp(b) - pd.Timestamp(a) == pd.Timedelta(days=1):
            runs[-1].append(b)
        else:
            runs.append([b])
    return [c for r in runs for c in cut(r, n)]


if __name__ == "__main__":
    if sys.argv[1:] == ["2026"]:
        new = runs_of(days26())
        txt = "\n".join(" ".join(s) for s in new) + "\n"
        open(f"{HERE}/closed-2026-spells.txt", "w").write(txt)
        json.dump(dict(spells=len(new), days=sum(map(len, new)), sha256=hashlib.sha256(txt.encode()).hexdigest()), open(f"{HERE}/split-2026.json", "w"), indent=1)
        print("2026:", len(new), "spells", sum(map(len, new)), "days")
        sys.exit()
    spells = runs_of(days())
    rnd = np.random.default_rng(SEED)
    closed = []
    for y in sorted({s[0][:4] for s in spells}):
        own = [s for s in spells if s[0][:4] == y]
        closed += [own[i] for i in rnd.permutation(len(own))[: len(own) // 2]]
    closed.sort()
    open_ = [s for s in spells if s not in closed]
    out = dict(seed=SEED)
    for k, v in (("open", open_), ("closed", closed)):
        txt = "\n".join(" ".join(s) for s in v) + "\n"
        with open(f"{HERE}/{k}-spells.txt", "w") as f:
            f.write(txt)
        out[k] = dict(spells=len(v), days=sum(map(len, v)), sha256=hashlib.sha256(txt.encode()).hexdigest())
    json.dump(out, open(f"{HERE}/split.json", "w"), indent=1)
    print(out, "longest", max(map(len, spells)))
