"""python test_table.py: the sun, and invented warnings."""
import numpy as np
import pandas as pd
from shapely.geometry import box

import table as T

s = lambda x: (pd.Timestamp(x) - pd.Timestamp(0)).total_seconds()
# Norman, 21 March 2024: sunrise 7:35, sunset 19:44 CDT (12:35 and 0:44 UTC).
for t, p in (("2024-03-21 12:30", "after"), ("2024-03-21 12:40", "day"), ("2024-03-21 22:35", "day"), ("2024-03-21 22:55", "evening"), ("2024-03-22 02:35", "evening"), ("2024-03-22 02:55", "late"), ("2024-03-22 06:30", "late"), ("2024-03-22 06:50", "after")):
    assert T.part(s(t), 35.22, -97.44) == p, (t, p, T.part(s(t), 35.22, -97.44))
o = pd.DataFrame([("A", 0, 600, box(-98, 35, -97, 36)), ("A", 600, 1800, box(-97.5, 35, -97, 36)), ("B", 1200, 3000, box(-98, 35, -97, 36)), ("C", 9000, 9900, box(-98, 35, -97, 36))], columns=["event", "a", "b", "g"])
c = lambda t, lon, **k: T.covered(o, t, 35.5, lon, **k)
assert c(900, -97.2) == (900.0, None)  # the same warning, its outline changed: since the beginning
assert c(900, -97.8) == (None, 300.0)  # cut out of the outline; warned again 5 minutes later
assert c(1500, -97.8) == (300.0, None)
assert c(1500, -97.2) == (1500.0, None)
assert c(2400, -97.2) == (1200.0, None) and c(2400, -97.2, join=True) == (2400.0, None)  # A has ended: B counts, or both in a row
assert c(6000, -97.2) == (None, 3000.0) and c(900, -96.99) == (None, None) and c(900, -96.99, km=2.0) == (900.0, None)
assert c(0, -97.2) == (0.0, None)
print("fine")
