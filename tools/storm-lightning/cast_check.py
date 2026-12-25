"""
Is LightningCast fed rightly? Its chance at the place against what it was taught: any part of a satellite flash there (not its middle), in
the 60 minutes after its picture.  PEOPLE=<census file> python cast_check.py <cast.py's folder> <day>…  (days we learned from only)
"""
import io
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import h5py
import numpy as np

import cast_truth as CT
import grids_at as G
import look as K


def parts(url):
    try:
        with h5py.File(io.BytesIO(G.get(url).content), "r") as d:
            la, lo = K.number(d["event_lat"]), K.number(d["event_lon"])
            k = (la > 23) & (la < 51) & (lo > -127) & (lo < -64)
            return np.stack([la[k], lo[k]])
    except Exception:
        return np.zeros((2, 0))


folder, days = sys.argv[1], sys.argv[2:]
assert set(days) <= set(open(f"{G.HERE}/final/learned-from.txt").read().split())
P, s, near, flash = G.Places(), [], {4: [], 6: [], 10: []}, []
with ThreadPoolExecutor(8) as net:
    for d in days:
        for k in CT.TIMES:
            f = f"{folder}/{d}_{k}.npy"
            if not os.path.exists(f):
                continue
            t = G.R.O.begins(d) + 7200 * k + 300 - 223  # when its picture began
            u = [x[1] for x in CT.urls(t, t + 3600)]
            e, c = np.concatenate(list(net.map(parts, u)), 1), np.concatenate([x for x in net.map(K.flashes, u) if x is not None], 1)
            km = G.cKDTree(G.flat(*e)).query(P.xyz)[0]
            s.append(np.load(f)[0])
            flash.append(G.cKDTree(G.flat(*c)).query(P.xyz)[0] <= 10)
            for r in near:
                near[r].append(km <= r)
s = np.concatenate(s)
z = np.minimum((s * 10).astype(int), 9)
print("said", [round(100 * float(s[z == b].mean())) for b in range(1, 10)])
for n, y in (*((f"any part within {r} km", near[r]) for r in near), ("a flash's middle within 10 km (our count)", flash)):
    y = np.concatenate(y)
    print(n, [round(100 * float(y[z == b].mean())) for b in range(1, 10)], "Brier", round(float(((s - y) ** 2).mean()), 5), "without any knowledge", round(float(y.mean() * (1 - y.mean())), 5))
