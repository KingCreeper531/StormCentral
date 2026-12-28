"""Rotation in the lowest scan at every look of the tightness gate's marks (marks_scans.one). No outcome is read.  python tight_scans.py <folder>  → scans.parquet"""
import json
import sys
from multiprocessing import Pool

import pandas as pd

from marks_scans import one


def safe(a):
    try:
        return one(a)
    except Exception as e:
        return {"why": f"{type(e).__name__}: {e}"[:80]}


if __name__ == "__main__":
    folder = sys.argv[1]
    ask = [((c[0], c[1]), (j["key"], c[2], c[3] / 1000)) for j in json.load(open(f"{folder}/jobs.json")) for c in j["cells"]]
    with Pool(4) as p:
        got = p.map(safe, [a for _, a in ask], 4)
    q = pd.DataFrame([dict(n=n, look=k, **g) for ((n, k), _), g in zip(ask, got)])
    q.to_parquet(f"{folder}/scans.parquet")
    print(len(q), "looks;", q.groupby("look").wide.agg(["size", "count"]).to_string(), q.why.value_counts().head().to_dict() if "why" in q else "")
