"""Draws the 60 days of the second gate from path 1's 140:  python draw.py <newer-days.txt> → gate-days.txt"""
import os
import sys

import numpy as np

d = sorted(open(sys.argv[1]).read().split())
k = np.sort(np.random.default_rng(20261224).choice(len(d), 60, replace=False))
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "gate-days.txt"), "w") as f:
    f.write("\n".join(d[i] for i in k) + "\n")
