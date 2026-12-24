"""
The signs again with zero moved (sets.py shift, signs.py), beside the same sets at the planned zero.

  python times.py <signs.parquet> <name=signs.parquet> ...
"""
import sys

import pandas as pd

from main import NAME, SIGNS, go, say

if __name__ == "__main__":
    base = pd.read_parquet(sys.argv[1])
    for a in sys.argv[2:]:
        name, f = a.split("=")
        d = pd.read_parquet(f)
        print(f"\n{name}: {d.set.nunique()} sets, {d.day.nunique()} days")
        say("strength, distance accounted for", go(d, "vrot", ["far"]))
        for s in SIGNS:
            say(NAME[s], go(d, s))
            say("    the same sets at the planned zero", go(base[base.set.isin(d.set)], s))
