"""Which days count, and the two halves.  python draw.py <repository>"""
import datetime as dt
import json
import subprocess
import sys

import numpy as np

show = lambda p: subprocess.run(["git", "-C", sys.argv[1], "show", p], capture_output=True, text=True, check=True).stdout
proof = "origin/tornado-look-test:tools/tornado-proof/"
off = json.loads(show(proof + "off-limits.json"))
shut = set(show(proof + "compare-days.txt").split()) | set(show("origin/tornado-early:tools/tornado-early/closed-days.txt").split()) | set(show("origin/tornado-early:tools/tornado-early/to-read/version-2.txt").split()) | set(show("origin/tornado-tables:storms/reserve-140.txt").split())
D = dt.date.fromisoformat
far = dt.timedelta(off["keep_clear_days_on_both_sides"])
spans = [(D(a) - far, D(b) + far) for a, b in off["two_weeks_each"]]
r = np.random.default_rng(20261227)
first = {y + int(r.integers(0, 2)) for y in range(2008, 2026, 2)}
for f, k in (("first", True), ("second", False)):
    n = [dt.date(y, 1, 1) + dt.timedelta(i) for y in range(2008, 2026) if (y in first) == k for i in range(366) if (dt.date(y, 1, 1) + dt.timedelta(i)).year == y]
    x = [str(d) for d in n if str(d) not in shut and not any(a <= d <= b for a, b in spans) and d < D(off["closed_from"]) - far]
    open(f"days-{f}.txt", "w").write("\n".join(x) + "\n")
    print(f, sorted({d[:4] for d in x}), len(x), "days,", len(n) - len(x), "left out")
