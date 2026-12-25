"""Draws the gate's days and my own check days from the free days, without a look at the weather:  python draw.py"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../storm-hail-wind"))
import reports as R  # noqa: E402

r = np.random.default_rng(20261225)
days = np.array(sorted(d for d in R.free() if d >= "2022-08-01" and d != "2024-05-09"))
warm = np.array(["04" <= d[5:7] <= "09" for d in days])
a, b = r.permutation(days[warm]), r.permutation(days[~warm])
for name, x in (("days.txt", [*a[:32], *b[:16]]), ("check-days.txt", [*a[32:72], *b[16:36]])):
    with open(f"{HERE}/{name}", "w") as f:
        f.write("\n".join(sorted(map(str, x))) + "\n")
    print(name, len(x), "of", len(days))
    if name == "days.txt":
        gate = set(map(str, x))
c = [d for d in map(str, [*a[72:], *b[36:]]) if d not in gate]
warm = [d for d in c if "04" <= d[5:7] <= "09"][: 100 - 32]
cold = [d for d in c if not "04" <= d[5:7] <= "09"][: 50 - 16]
with open(f"{HERE}/learn-days.txt", "w") as f:
    f.write("\n".join(sorted([*gate, *warm, *cold])) + "\n")
print("learn-days.txt", len(gate) + len(warm) + len(cold))
