"""python carry.py <old folder> <new folder>: looks already read for the same moment and scan are taken over (o.bin, o.jsonl)."""
import json
import sys
import glob

import numpy as np
import pandas as pd

old, new = sys.argv[1:]
a, b = (pd.read_parquet(f"{f}/moments.parquet") for f in (old, new))
key = lambda m: list(zip(m.day, m.storm, m.t))
at = {k: i for i, k in enumerate(key(b))}
to = {i: at[k] for i, k in enumerate(key(a)) if k in at}
want = {(j["key"], c[0], c[1]): c for j in json.load(open(f"{new}/jobs.json")) for c in j["cells"]}
had = {(j["key"], c[0], c[1]): c for j in json.load(open(f"{old}/jobs.json")) for c in j["cells"]}
n = 0
with open(f"{new}/o.bin", "wb") as out, open(f"{new}/o.jsonl", "w") as f:
    for g in sorted(glob.glob(f"{old}/?.jsonl")):
        x = np.memmap(g[:-5] + "bin", np.uint8, "r")
        for l in open(g):
            r, looks = json.loads(l), []
            for i, j, k in r.get("looks", []):
                w = want.get((r["key"], to.get(i), j))
                if w is not None and w[2:] == had[r["key"], i, j][2:]:
                    out.write(x[k * 25920 : (k + 1) * 25920].tobytes())
                    looks.append([to[i], j, n])
                    n += 1
            if looks:
                f.write(json.dumps({"key": r["key"], "start": r["start"], "end": r["end"], "looks": looks}) + "\n")
print(n, "looks taken over")
