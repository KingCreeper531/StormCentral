"""Two blind readings of the sets' reflectivity pictures put together (PLAN.md): how alike they are, and sets-eye.csv.

  python read_sets.py <folder with key.json, old.json, A.csv B.csv C.csv D.csv>
"""
import json
import sys

import pandas as pd

f = sys.argv[1]
r = lambda a: pd.concat([pd.read_csv(f"{f}/{k}.csv") for k in a]).drop_duplicates("k").set_index("k").eye.str.strip()  # noqa: E731
key, old = json.load(open(f"{f}/key.json")), set(json.load(open(f"{f}/old.json")))
d = pd.DataFrame(dict(n=key, one=r("AC").reindex(range(len(key))).values, two=r("BD").reindex(range(len(key))).values))
first = pd.read_csv("step1-lines.csv").set_index("n").eye
assert d.notna().all().all()
print(pd.crosstab(d.one, d.two))
a, b = d.one == "line", d.two == "line"
pe = a.mean() * b.mean() + (1 - a.mean()) * (1 - b.mean())
print("line or not, alike:", round((a == b).mean(), 2), "kappa", round(((a == b).mean() - pe) / (1 - pe), 2))
q = d[d.n.isin(old)]
print("against step 1:\n", pd.crosstab(first[q.n].values, [(q.one == "line").values, (q.two == "line").values], colnames=["one", "two"]))
d = d[~d.n.isin(old)]
o = pd.DataFrame(dict(n=first.index, one=first.values, two=first.values))
d = pd.concat([o, d]).sort_values("n")
d["eye"] = ["line" if x == y == "line" else "no" for x, y in zip(d.one, d.two)]
d["any"] = ["line" if "line" in (x, y) else "no" for x, y in zip(d.one, d.two)]
d.to_csv("sets-eye.csv", index=False)
