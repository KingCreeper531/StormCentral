"""
Version 2's rows out of its files, after both versions' whole chains were checked:   python rows_of_book.py <folder with live/> <out.parquet>

Prints how long before the moment its rows count from (30 s after the calculation begins, 20 to 30 for path 2) each file was finished; below 0 is too late. For replays and rehearsals of open days; nobody opens a counted run before its count.
"""
import datetime as dt
import sys

import numpy as np
import pandas as pd

import marks
from proof import VERSIONS

books = {k: marks.read(marks.Folder(sys.argv[1], v[:12]))[0] for k, v in VERSIONS.items()}
q = books["2"]
rows = [{**s, "said": x["ended"]} for x in q for s in x["storms"] if "score" in s]
d = pd.DataFrame(rows)
d["day"] = [(dt.datetime.fromtimestamp(t, dt.timezone.utc) - dt.timedelta(hours=12)).date().isoformat() for t in d.t]
d.to_parquet(sys.argv[2])
gaps = np.diff([x["begun"] for x in q])
early = (d.t - d.said).groupby([d.id.str[:3], d.t]).first()
print(len(books["1"]), "and", len(q), "files, both chains whole;", len(d), "rows; longest time between two files", round(gaps.max()), "s")
for k, v in early.groupby(level=0):
    print(f"path {k}: finished before its rows count, seconds: middle {v.median():.0f}, 90 of 100 at least {v.quantile(0.1):.0f}, least {v.min():.0f}")
