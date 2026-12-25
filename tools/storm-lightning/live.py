"""
What one live run costs:  PEOPLE=<census file> python live.py <open day> <hour 0 to 11 of its 12>…

Whole country, and only places people saved (200 drawn): files, MB, seconds for loading and counting, memory. Nothing is saved.
THREADS=1: one file at a time instead of 8.
"""
import collections
import os
import resource
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import lightgbm as lgb
import numpy as np

import look as K

G, got = K.G, collections.Counter()
real, spent = G.get, [0.0]


def get(*a, **k):
    s, r = time.time(), real(*a, **k)
    got["files"] += "params" not in k
    got["bytes"] += 0 if "params" in k else len(r.content)
    kind = next((n for n in ("GLM", "CMIPC", "Probability", "NLDN", "Reflectivity") if n in a[0]), "list")
    got[kind] += len(r.content)
    spent[0] += time.time() - s
    return r


G.get = get
day, hours = sys.argv[1], [int(k) for k in sys.argv[2:]]
G.R.allowed([day])
b, every = lgb.Booster(model_file=f"{G.HERE}/final/model.txt"), G.Places()
few = G.Places()
k = np.random.default_rng(0).choice(len(few.lat), 200, replace=False)
few.lat, few.lon, few.xyz = few.lat[k], few.lon[k], few.xyz[k]
THREADS = int(os.environ.get("THREADS", 8))
mem = lambda: round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e6, 2)
print("GB before the first run", mem())
with ThreadPoolExecutor(THREADS) as net:
    src = {"chance": G.Chances(day, 30), "s30": G.Strokes(day, 30), "s5": G.Strokes(day, 5)} | {p: K.Echo(day, p) for p in (K.RAIN, K.TEN, K.TWENTY)}
    K.moment(few, day, hours[0], src, net)  # so that nothing is compiled while the clock runs
    for name, P in (("whole country", every), ("200 places", few)):
        for h in hours:
            got.clear()
            s, c = time.time(), time.process_time()
            q, _ = K.moment(P, day, h, src, net)
            m = 0 if q is None else len(b.predict(np.stack([q[n].to_numpy(np.float32) if n in q else np.full(len(q), np.nan, np.float32) for n in b.feature_name()], 1), num_threads=min(4, THREADS)))
            print(name, h, f"{time.time() - s:.0f} s, {time.process_time() - c:.0f} s of one core, {m} places near something, {got['files']} files, {got['bytes'] / 1e6:.1f} MB:", {n: round(v / 1e6, 1) for n, v in got.items() if n not in ("files", "bytes")}, flush=True)
print("most memory", mem(), "GB")
