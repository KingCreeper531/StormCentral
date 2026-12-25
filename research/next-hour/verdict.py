"""The questions E, F and G of TEST.md: verdict.py <set> <results folder> <network> <blurred method>"""
import sys
from report import *
from chance import brier, days_of

def word(d): lo, hi = span(d[1]); return "win" if lo > 0 else "loss" if hi < 0 else "tie"

if __name__ == "__main__":
    which, folder, a, b = sys.argv[1:5]
    R = Results(which, folder, [a, b]); print(f"{a} against {b}, {len({i for i, _ in R.meta})} days\n")
    for t in (20, 35):
        for l in (30, 60):
            d = R.value(lambda x, y: 100 * (1 - x[0] / y[0]), *(brier(days_of(R, n, l, t)) for n in (a, b)))
            print(f"E, {t} dBZ, {l} min, Brier skill %: {show(d, 1)}: {word(d)}")
    def differ(name, get):
        x, y = (R.value(csi, get(n)) for n in (a, b)); d = (x[0] - y[0], x[1] - y[1])
        print(f"{name}: {x[0]:.3f} and {y[0]:.3f}, {show(d)}: {word(d)}")
    differ("F, new storms, 60 min, CSI", lambda n: R.by_day(n, "new_60_35"))
    for kind in ("growing", "dying"):
        for l in (30, 60): differ(f"G, {kind}, {l} min, CSI", lambda n: change(R, n, l)[kind])
