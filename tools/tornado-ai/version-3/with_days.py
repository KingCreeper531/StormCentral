"""
Runs a script of the frozen radar-only package on version 3's own days (days-308.txt), which its lock doesn't know. The package itself isn't changed;
no other day is let in, and may_know (tornadoes) stays shut for them.   RADAR=<checkout>/tools/radar-only python with_days.py <script.py> <its arguments…>
"""
import os
import runpy
import sys

RADAR = os.environ["RADAR"]
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, RADAR)
import which_days as D  # noqa: E402

D.FIRST = set(open(os.path.join(HERE, "days-308.txt")).read().split())
D.SECOND, D.HELD = set(), D.HELD
assert len(D.FIRST) == 308 and min(D.FIRST) >= "2023" and max(D.FIRST) < "2026" and not D.FIRST & D.HELD
sys.argv = sys.argv[1:]
sys.argv[0] = os.path.join(RADAR, sys.argv[0])
if __name__ == "__main__":
    runpy.run_path(sys.argv[0], run_name="__main__")
