"""python test_hidden.py <empty folder>: made-up looks. A sign that only grows from look to look has to be found by A and not by B."""
import json
import sys

import numpy as np
import pandas as pd

import learn as L

folder = sys.argv[1]
r = np.random.default_rng(0)
real = pd.read_parquet(f"{sys.argv[2]}/moments.parquet")
m = real[real.scan2 >= 0].sample(1500, random_state=0).reset_index(drop=True)
m["y"] = (r.random(len(m)) < 0.4).astype(int)
m["who"] = [f"x{i}" if y else "" for i, y in enumerate(m.y)]
m.to_parquet(f"{folder}/moments.parquet")
b = np.clip(r.normal(120, 12, (len(m) * 3, 5, L.N, L.N)), 1, 255).astype(np.uint8)
for i, y in enumerate(m.y):
    for j in range(3):  # the newest looks alike in both; only the yes ones were weaker before
        s = 70 if j == 0 or not y else 70 - 30 * j
        u, v = r.integers(28, 42, 2)
        b[3 * i + j, 2:4, u : u + 5, v : v + 5] = 125 + s
b.tofile(f"{folder}/0.bin")
json.dump([{"cells": [[i, j, 100.0, 60000, 10, 5] for i in range(len(m)) for j in range(3)]}], open(f"{folder}/jobs.json", "w"))
with open(f"{folder}/0.jsonl", "w") as f:
    for i in range(len(m)):
        f.write(json.dumps({"key": str(i), "start": 0, "end": float(m.t[i]) - 100, "looks": [[i, j, 3 * i + j] for j in range(3)]}) + "\n")
