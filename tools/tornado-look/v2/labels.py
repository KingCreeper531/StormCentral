"""
"Right" for every row of the tables with its mark where the storm's tornado usually is (the common judge's at_tornado).

  python labels.py <work> <table folder> <out> <list of days>      → <out>/<day>.npy
"""
import os
import sys
from multiprocessing import Pool

import numpy as np

import chains
import netjoin
import objects as O
import train as T


def one(a):
    folder, out, d, tor = a
    t = T.Table(folder, d, ["_y", "_up", "_lat", "_lon", "_east", "_north"])
    c = t.c
    when = c["_up"] + O.CALC_S
    if not len(when):
        y = old = np.zeros(0, bool)
    else:
        lat, lon = netjoin.at_tornado(c)
        old = chains.right(tor, when, c["_lat"].astype(float), c["_lon"].astype(float), c["_east"].astype(float), c["_north"].astype(float))
        y = chains.right(tor, when, lat, lon, c["_east"].astype(float), c["_north"].astype(float))
    np.save(f"{out}/{d}.npy", y)
    return int(c["_y"].sum()), int((old != c["_y"]).sum()), int(y.sum())


if __name__ == "__main__":
    work, folder, out, listed = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    tor = O.tornadoes(work)
    ds = T.days(folder, listed)
    near = {d: [q for q in tor if O.begins(d) - 7200 <= q["t0"] < O.begins(d) + 90000] for d in ds}
    with Pool(int(os.environ.get("THREADS", 4))) as p:
        r = np.array(p.map(one, [(folder, out, d, near[d]) for d in ds], 8))
    print(len(ds), "days; right rows of the table", r[:, 0].sum(), ", counted again differently", r[:, 1].sum(), "; right at the tornado's place", r[:, 2].sum())
