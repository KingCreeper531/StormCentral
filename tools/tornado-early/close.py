#!/usr/bin/env python3
"""Draws the days kept closed until a candidate is frozen (closed-days.txt). Run once, before the next version existed.

  python close.py <order.txt> <fields>     the reading order, and the folder of days already read

Ten days of each calendar month by a fixed start number, from the free days that weren't read, weren't among the next 30 to be
read, and aren't compare days. No count of tornadoes is looked at. fields.py refuses these days unless OPEN=1 is set.
"""
import glob, os, sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
words = lambda f: open(os.path.join(HERE, f)).read().split()

if __name__ == "__main__":
    out = f"{HERE}/closed-days.txt"
    if os.path.exists(out):
        sys.exit("already drawn")
    read = {os.path.basename(f)[:10] for f in glob.glob(f"{sys.argv[2]}/*")} | set(words("days-read.txt"))
    soon = [d for d in open(sys.argv[1]).read().split() if d not in read][:30]
    left = sorted(set(words("../tornado-proof/free-days.txt")) - read - set(soon) - set(words("../tornado-proof/compare-days.txt")))
    rng = np.random.default_rng(20261224)
    got = [d for m in range(1, 13) for d in rng.choice([d for d in left if int(d[5:7]) == m], 10, replace=False)]
    open(out, "w").write("\n".join(sorted(got)) + "\n")
    print(len(left), "to draw from,", len(got), "closed")
