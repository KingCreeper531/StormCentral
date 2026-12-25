"""
The rows that get a picture in the second step (SECOND.md) and their scans. No truth is read.

  python second_rows.py chosen <folder>               the 140 choosing days → moments.parquet, jobs.json
  OPEN_COUNT=1 python second_rows.py others <folder>  the 280 others, only after the keeper's yes and the rehearsal
"""
import os
import sys

import base as B
import pick

which, folder = sys.argv[1:]
chosen = set(open(f"{B.DATA}/chosen-140.txt").read().split())
assert len(chosen) == 140
if which == "others" and os.environ.get("OPEN_COUNT") != "1":
    raise SystemExit("the counting days are shut")
days = sorted(chosen if which == "chosen" else set(open(f"{B.DATA}/newer-days.txt").read().split()) - chosen)
os.makedirs(folder, exist_ok=True)
d = B.table("newer-days.parquet", days, ["second"])
d = d[(d["first"] >= 0.02) & (d.second >= 0.05)].drop(columns="second").reset_index(drop=True)
m, jobs = pick.scans(d, folder)
print(len(days), "days;", len(m), "rows, with a scan", int((m.scan0 >= 0).sum()), ", with three", int((m.scan2 >= 0).sum()), ";", len(jobs), "scans,", sum(len(j["cells"]) for j in jobs.values()), "looks")
