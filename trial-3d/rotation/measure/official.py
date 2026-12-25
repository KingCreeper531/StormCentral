"""All official tornadoes of the open days as straight lines, for counting false debris signs. python official.py <folder> <out.json>"""
import json
import os
import sys

from truth import day_of, storm_events

days = set(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "open-days.txt")).read().split())
s = storm_events(sys.argv[1], [2020, 2021, 2022])
out = []
for x in s.itertuples():
    if day_of(x.t0) in days:
        t1 = max(x.t1, x.t0 + 60)
        out.append(dict(t0=x.t0, t1=t1, lat=[x.BEGIN_LAT, x.END_LAT], lon=[x.BEGIN_LON, x.END_LON], knots=[[x.t0, 0], [t1, 1]]))
json.dump(out, open(sys.argv[2], "w"))
print(len(out))
