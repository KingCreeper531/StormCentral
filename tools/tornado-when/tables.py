"""
Writes the versions as gain.py reads them: today, place (try 4), and the same for ProbTor at the same storms.

  python tables.py <folder>                 140 choosing days, learned in folds on them
  OPEN_COUNT=1 python tables.py <folder>    the 280 others, learned in folds on all 420
"""
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import pandas as pd

import common as C
from count import shifted
import tries as T

J = C.J
if __name__ == "__main__":
    out, chosen = sys.argv[1], C.days()
    ds = C.days("others") if os.environ.get("OPEN_COUNT") == "1" else chosen
    every = sorted(set(ds) | set(chosen))
    tor, raw = C.tornadoes(every), J.at_tornado(C.rows(every))
    with ProcessPoolExecutor(4) as ex:
        d = pd.concat(ex.map(T.truths, [(k, g, tor[k]) for k, g in raw.groupby("day")], chunksize=4), ignore_index=True)
    back, side = shifted(d)
    # ProbTor's own shift: from its own surer rows and without the network's map.
    his = shifted(d, d.probtor10 >= 30, [c for c in T.PLACE if c != "map"])
    ptor = d.assign(score=d.probtor10.astype(float))
    for name, q, (back, side) in (("net", d[d.score >= 0.02], (back, side)), ("ptor", ptor[ptor.score >= 2], his)):
        for kind, x in (("today", q), ("place", J.at_tornado(q, behind=-back[q.index], right=side[q.index]))):
            x = x[x.day.isin(set(ds))]
            x[["day", "t", "lat", "lon", "east", "north", "score", "id"]].to_parquet(f"{out}/{name}-{kind}.parquet")
    open(f"{out}/days.txt", "w").write("\n".join(ds) + "\n")
    print(len(ds), "days, learned from", len(every))
