"""
The rows that get a picture in the second step (SECOND.md) and their scans. No truth is read.

  python second_rows.py chosen <folder>               the 140 choosing days → moments.parquet, jobs.json
  python second_rows.py others1|others2 <folder>      the 280 others, every second day each; blind reading only
"""
import os
import sys

import base as B
import pick

which, folder = sys.argv[1:]
chosen = set(open(f"{B.DATA}/chosen-140.txt").read().split())
assert len(chosen) == 140
others = sorted(set(open(f"{B.DATA}/newer-days.txt").read().split()) - chosen)
days = {"chosen": sorted(chosen), "others1": others[::2], "others2": others[1::2]}[which]
os.makedirs(folder, exist_ok=True)
d = B.table("newer-days.parquet", days, ["second6"])
d = d[(d["first"] >= 0.02) & (d.second6 >= 0.05)].drop(columns="second6").reset_index(drop=True)
m, jobs = pick.scans(d, folder)
print(len(days), "days;", len(m), "rows, with a scan", int((m.scan0 >= 0).sum()), ", with three", int((m.scan2 >= 0).sum()), ";", len(jobs), "scans,", sum(len(j["cells"]) for j in jobs.values()), "looks")
