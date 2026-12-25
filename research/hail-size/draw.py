"""Which days count, and the two halves.  python draw.py <repository>"""
import datetime as dt
import json
import subprocess
import sys

import numpy as np

show = lambda p: subprocess.run(["git", "-C", sys.argv[1], "show", p], capture_output=True, text=True, check=True).stdout
proof = "origin/tornado-look-test:tools/tornado-proof/"
off = json.loads(show(proof + "off-limits.json"))
shut = set(show(proof + "compare-days.txt").split()) | set(show("origin/tornado-early:tools/tornado-early/closed-days.txt").split()) | set(show("origin/tornado-tables:storms/reserve-140.txt").split())
D = dt.date.fromisoformat
far = dt.timedelta(off["keep_clear_days_on_both_sides"])
spans = [(D(a) - far, D(b) + far) for a, b in off["two_weeks_each"]]
days = [dt.date(2016, 1, 1) + dt.timedelta(k) for k in range((dt.date(2026, 1, 1) - dt.date(2016, 1, 1)).days)]
keep = [d for d in days if str(d) not in shut and not any(a <= d <= b for a, b in spans) and d < D(off["closed_from"]) - far]
block = np.array([d.toordinal() // 5 for d in keep])
names = np.random.default_rng(20261226).permutation(np.unique(block))
first = set(names[: len(names) // 2])
for f, k in (("days-first.txt", True), ("days-second.txt", False)):
    x = [str(d) for d, b in zip(keep, block) if (b in first) == k]
    open(f, "w").write("\n".join(x) + "\n")
    print(f, len(x), "days")
print(len(days) - len(keep), "days left out")
