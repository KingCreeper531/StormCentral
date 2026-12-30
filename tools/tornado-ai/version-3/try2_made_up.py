"""
Try 2's count and network on made-up numbers, before a real one (TRY-2.md). No real network's word is read.

  RADAR=… python try2_made_up.py count <folder of pack>          scores of known worth: does the count give them back, and the line?
  RADAR=… python try2_made_up.py pictures <folder of pack> <to>  noise in place of the pictures, SIGN (0.5) of the yes rows with a faint blob; learn from it with try2_learn.py
"""
import os
import shutil
import sys

import numpy as np
import pandas as pd

import try2_count as C

what, folder, *to = sys.argv[1:]
CLEAR = bool(os.environ.get("CLEAR"))  # a sign that can't be missed, to try the machinery
m = pd.read_parquet(f"{folder}/rows.parquet")
r = np.random.default_rng(5)
if what == "count":
    # one storm says about the same for half an hour, so the noise hangs together
    key = pd.factorize(m.day + "/" + m.storm.astype(str) + "/" + (m.t // 1800).astype(int).astype(str))[0]
    noise = lambda: r.normal(size=key.max() + 1)[key]
    y, base = (m.y == 1).to_numpy(float), C.lab(m.without.fillna(1e-4).clip(1e-4, 0.9999).to_numpy(float))
    for name, d in (("knows nothing (0 is right)", (0, 0, 0, 0)), ("knows only the old chance", None), ("60, 62, 64, 66 of 100 pairs", (0.36, 0.43, 0.51, 0.58))):
        got = {p: [base + 0 * y if d is None else noise() + d[i] * y for _ in range(3)] for i, p in enumerate(C.POINTS)}
        C.say(m, got, m.judge.to_numpy(), name, 1000)
else:
    to = to[0]
    os.makedirs(to, exist_ok=True)
    for f in ("rows.parquet", "share.json", "days.txt"):
        shutil.copy(f"{folder}/{f}", to)
    many = int(m[["l0", "l1", "l2"]].max().max()) + 1
    on = np.zeros(many, bool)
    on[m.l0[(m.y == 1) & (r.random(len(m)) < float(os.environ.get("SIGN", 0.5)))]] = True
    with open(f"{to}/looks.bin", "wb") as o:
        for i in range(many):
            x = r.integers(60, 197, (5, 72, 72), np.uint8)
            if on[i]:
                a, b = r.integers(24, 40, 2)
                n = 14 if CLEAR else 8
                x[3, a : a + n, b : b + n] = np.minimum(x[3, a : a + n, b : b + n].astype(int) + (100 if CLEAR else 40), 255)
            o.write(x.tobytes())
    print(many, "pictures,", on.sum(), "with a sign")
