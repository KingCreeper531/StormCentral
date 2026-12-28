"""Gigabytes and volumes the reader would load for days, from the archive's lists alone.  python cost.py <rows> <folder of first.py> <days.txt> [border]"""
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import pandas as pd

import read as X
import which_days as D

F = X.F


def one(a):
    folder, first, border, day = a
    size = {}

    def volumes(icao, d):
        out = {}
        for k, _, n in F.radar.listing(F.radar.L2, f"{d:%Y/%m/%d}/{icao}/"):
            m = re.search(r"(\d{8})_(\d{6})(?:_V\d\d)?(?:\.gz)?$", k)
            if m and n > 200_000:
                size[k] = n
                out[int(F.dt.datetime.strptime(m[1] + m[2], "%Y%m%d%H%M%S").replace(tzinfo=F.UTC).timestamp())] = k
        return out

    F.radar.volumes = volumes
    d = pd.read_parquet(f"{folder}/{day}.parquet")
    d["p"] = X.chances(first, day, d)
    if not (d.p >= X.LOOK).any():
        return [day, 0, 0, 0, 0, 0]
    with ThreadPoolExecutor(6) as ex:
        _, near, more, vs = X.plan(d, border, ex)
    whole = sum(size[vs[s][k]] for s, j in near.items() for k, c in j.items() if any(q for _, q in c))
    part = sum(min(size[vs[s][k]], 5_600_000) if not vs[s][k].endswith(".gz") else size[vs[s][k]] for s, j in near.items() for k, c in j.items() if not any(q for _, q in c))
    other = sum(min(size[vs[s][k]], 2_600_000) if not vs[s][k].endswith(".gz") else size[vs[s][k]] for s, j in more.items() for k in j)
    return [day, whole / 1e9, part / 1e9, other / 1e9, sum(map(len, near.values())), sum(q for j in near.values() for c in j.values() for _, q in c)]


if __name__ == "__main__":
    folder, first, listed, *b = sys.argv[1:]
    border = float(b[0]) if b else json.load(open(f"{first}/first.json"))["reading border"]
    with Pool(4) as p:
        o = pd.DataFrame(p.map(one, [(folder, first, border, d) for d in D.may_read(open(listed).read().split())], chunksize=1), columns=["day", "whole", "beginnings", "others", "volumes", "deep looks"])
    print("border", round(border, 5), len(o), "days", o.drop(columns="day").sum().round(1).to_dict(), "a day GB", round(o[["whole", "beginnings", "others"]].sum(axis=1).mean(), 2), "most", round(o[["whole", "beginnings", "others"]].sum(axis=1).max(), 1))
