"""
Version 2's rows out of its files, after the whole chain was checked:   python rows_of_book.py <folder with live/> <out.parquet>

Prints how long each file came after the moment its rows count from. For replays and rehearsals of open days; nobody opens a counted run before its count.
"""
import datetime as dt
import sys

import numpy as np
import pandas as pd

import marks

q, last = marks.read(marks.Folder(sys.argv[1]))
rows = [{**s, "said": x["ended"]} for x in q for s in x["storms"] if "score" in s]
d = pd.DataFrame(rows)
d["day"] = [(dt.datetime.fromtimestamp(t, dt.timezone.utc) - dt.timedelta(hours=12)).date().isoformat() for t in d.t]
d.to_parquet(sys.argv[2])
gaps = np.diff([x["begun"] for x in q])
late = (d.said - d.t).groupby([d.id.str[:3], d.t]).first()
print(len(q), "files, the chain is whole;", len(d), "rows; longest time between two files", round(gaps.max()), "s")
for k, v in late.groupby(level=0):
    print(f"path {k}: said after the moment the rows count from, seconds: middle {v.median():.0f}, 90 of 100 {v.quantile(0.9):.0f}, most {v.max():.0f}")
