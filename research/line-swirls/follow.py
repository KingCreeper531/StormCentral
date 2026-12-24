"""
For the fake "merely getting stronger" (PLAN.md): the strength of every swirl of the sets in the scans after zero.

  python follow.py <out folder of sets.py> <eye.csv> <follow folder>
"""
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import pandas as pd

import level2 as L
import lines as N
import swirl as S
from sets import sets


def one(a):
    r, all_, out = a
    f = f"{out}/{r['n']:04d}.json"
    if os.path.exists(f):
        return
    try:
        z, low = r["zero"], []
        with ThreadPoolExecutor(1) as ex:
            for q in [ex.submit(L.fetch, k) for k in N.volumes(r["site"], z - 60, z + 15 * 60).values()]:
                b = q.result()
                low += [c for c in (L.volume(b, 0, 180.1, want=("REF", "VEL"), top=0.75) if b else []) if "VEL" in c and len(c["az"]) > 300 and z < c["t"] <= z + 15 * 60]
        low.sort(key=lambda c: c["t"])
        got = [[[round(c["t"] - z), S.look(c, s["x"] + r["u"] * (c["t"] - z), s["y"] + r["v"] * (c["t"] - z), 4.0)["vrot"]] for c in low] for s in all_]
        json.dump(got, open(f, "w"))
    except Exception as e:
        print(r["n"], type(e).__name__, e, flush=True)


if __name__ == "__main__":
    src, eye, out = sys.argv[1:4]
    os.makedirs(out, exist_ok=True)
    Q, _ = sets(src, dict(zip(*pd.read_csv(eye)[["n", "eye"]].values.T)))
    with Pool(4) as p:
        list(p.imap_unordered(one, [(r, [o, *t], out) for r, o, t in Q], chunksize=1))
