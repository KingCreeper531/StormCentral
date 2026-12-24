"""
Storms with a tornado soon, and storms with the same chance and distance but none.

  python sets.py <newer-days.parquet> <chosen-140.txt> <jobs.parquet>
"""
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", "tornado-look")]
from storms import RADARS  # noqa: E402

EACH, CHANCE, KM = 3, 0.1, 10  # quiet storms for each; how close in the logit of the chance, and in km to the radar


def logit(p):
    return np.log(p / (1 - p))


def table(src, days):
    d = pd.read_parquet(src)
    d["day"] = d.day.astype(str)
    d = d[d.day.isin(days)].copy()
    d["ever"] = d.groupby(["day", "storm"]).right.transform("max")
    d = d[d["second"] >= 0.01].copy()
    la, lo = d.lat.to_numpy(float)[:, None], d.lon.to_numpy(float)[:, None]
    names, at = list(RADARS), np.array(list(RADARS.values()))
    k = 111.195 * np.hypot(la - at[:, 0], (lo - at[:, 1]) * np.cos(np.radians(la)))
    d["site"], d["km"] = np.array(names)[k.argmin(1)], k.min(1)
    d["t"] = d.known.astype("datetime64[ms, UTC]").astype("int64") / 1000
    d["z"] = logit(d["second"].astype(float))
    return d[d.km <= 150]


if __name__ == "__main__":
    src, listed, out = sys.argv[1:]
    d = table(src, set(open(listed).read().split()))
    rnd = np.random.default_rng(20261224)
    c = d[d.right & d.minutes.between(3, 30)]
    c = c.assign(off=(c.minutes - 15).abs()).sort_values(["off", "day", "storm", "t"]).drop_duplicates(["day", "storm"])
    q = d[~d.ever].sample(frac=1, random_state=1)
    z, km, key = q.z.to_numpy(), q.km.to_numpy(), pd.factorize(q.day + "_" + q.storm.astype(str))[0]
    used, rows, few = set(), [], 0
    for n, (i, r) in enumerate(c.sample(frac=1, random_state=2).iterrows()):
        ok = np.flatnonzero((abs(z - r.z) <= CHANCE) & (abs(km - r.km) <= KM))
        got = []
        for k in rnd.permutation(ok):
            if key[k] not in used:
                used.add(key[k])
                got.append(k)
                if len(got) == EACH:
                    break
        few += len(got) < EACH
        if got:
            rows.append(r.to_dict() | dict(set=n, tornado=True))
            rows += [q.iloc[k].to_dict() | dict(set=n, tornado=False) for k in got]
    o = pd.DataFrame(rows).rename(columns={"east": "u", "north": "v"}).drop(columns=["off", "ever"])
    o["name"] = [f"{a}_{b}_{int(t)}" for a, b, t in zip(o.day, o.storm, o.t)]
    o.to_parquet(out)
    print(len(c), "storms with a tornado,", o.set.nunique(), "sets,", few, "with fewer than", EACH, "quiet ones,", len(o), "storms in all,", c.day.nunique(), "days with a tornado storm")
