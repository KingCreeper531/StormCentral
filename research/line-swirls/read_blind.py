"""The blind reader against the key: how often a swirl was seen at the tornado's place and at the fake.

  python read_blind.py <blind folder> <swirl folder> > step1-eye.json
"""
import glob
import json
import sys

import pandas as pd

from count1 import last, ranged

if __name__ == "__main__":
    b, w = sys.argv[1:3]
    d = pd.read_csv(f"{b}/key.csv", dtype={"n": str}).merge(pd.read_csv(f"{b}/read.csv"), on="picture")
    R = {f[-9:-5]: json.load(open(f)) for f in glob.glob(f"{w}/*.json")}
    out = {}
    for name, ok in (("yes", {"yes"}), ("yes or maybe", {"yes", "maybe"})):
        a = {(q.n, q.spot): q.answer in ok for q in d.itertuples()}
        for g, lo, hi in (("all", 0, 999), ("0-100 km", 0, 100), ("over 100 km", 100, 999)):
            D = [r | dict(key=n) for n, r in sorted(R.items()) if lo <= r["far"] < hi]
            out[f"{name}, {g}"] = dict(n=len(D)) | ranged(D, lambda r: (a.get((r["key"], 0), False), [a[(r["key"], 1)]] if (r["key"], 1) in a else []))
    auto = [bool((c := last(R[q.n]["spots"][q.spot], R[q.n]["t0"], -60)) and (c["vrot"] or 0) >= 10) for q in d.itertuples()]
    out["agrees with the automatic search"] = pd.crosstab(d.answer, pd.Series(auto, name="automatic")).to_dict()
    json.dump(out, sys.stdout, indent=1, default=str)
