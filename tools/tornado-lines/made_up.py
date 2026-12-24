"""
Tries gate.py with made-up tornadoes, so that a mistake in it shows before the look:  python made_up.py <lines folder> <days.txt> <empty folder>

Writes two tables: one without any effect, one where number 1 has a planted odds ratio of 1.8. gate.py look has to find nothing in the first
and number 1 in the second. The truth isn't read.
"""
import os
import sys

import numpy as np
import pandas as pd

import gate

lines, listed, out = sys.argv[1:4]
days = open(listed).read().split()
q = gate.rows(lines, days)
v = np.nan_to_num(gate.even(gate.nine(q).iloc[:, 0].to_numpy(float)))
piece = pd.factorize(q.day + "_" + q.track.astype(str) + "_" + (q.time // 1800).astype(str))[0]
z = np.log(q.blend.clip(1e-4, 0.9) / (1 - q.blend.clip(1e-4, 0.9))).to_numpy(float)
r = np.random.default_rng(3)
for name, b in (("none", 0), ("planted", np.log(1.8))):
    m = np.bincount(piece, z + b * v) / np.bincount(piece)
    y = (r.random(len(m)) < 1 / (1 + np.exp(-m)))[piece]
    os.makedirs(f"{out}/{name}", exist_ok=True)
    t = pd.DataFrame({"day": q.day, "row": q.row, "right": y, "minutes_to_it": np.where(y, 15.0, np.nan)})
    t.to_parquet(f"{out}/{name}/places-0.parquet")
