"""
The only REAL tornado in this folder: Waurika, Oklahoma, 30 May 1976, photographed from both sides along one road within
seconds. Both photos are public domain (https://www.spc.noaa.gov/faq/tornado/torscans.htm: "Photo courtesy of NSSL";
the one looking east was released at this size by David Hoadley). They aren't kept here; the outline below was read by
hand from the 499-pixel scans, each edge good to about 1.5 pixels.

What isn't known: how far the cameras stood, their lenses, their exact places. So nothing here is in metres. What can be
checked is whether two people on opposite sides give the same shape, mirrored.
"""
import json
import numpy as np

WEST = dict(ground=240, rows=[180, 190, 200, 210, 215], left=[251, 256.7, 263.5, 271.7, 275], right=[275, 270.5, 271, 274.5, 278])
EAST = dict(ground=230, rows=[165, 175, 185, 195, 205], left=[248, 248, 246.5, 239.5, 234.5], right=[268, 263, 251, 246, 237.5])
rng = np.random.default_rng(1)


def shape(p, mirror):
    j = lambda n: rng.normal(0, 1.5, n)
    rows = np.array(p["rows"], float)
    l, r = p["left"] + j(5), p["right"] + j(5)
    h = p["ground"] + rng.normal(0, 2) - rows
    mid = (l + r) / 2 * (-1 if mirror else 1)
    slope = np.polyfit(h, mid, 1)[0]
    w = np.maximum(r - l, 0.5)
    opening = np.polyfit(h, w, 1)[0]  # how much wider per bit of height
    return -np.degrees(np.arctan(slope)), np.degrees(2 * np.arctan(opening / 2)), np.interp(50, h[::-1], w[::-1]) / 50


a = np.array([shape(WEST, False) for _ in range(4000)])
b = np.array([shape(EAST, True) for _ in range(4000)])
out = {}
for i, k in enumerate(("lean to the south going up, degrees", "opening angle, degrees", "width 50 pixels up, as a part of that height")):
    out[k] = {n: [round(float(x), 2) for x in (np.median(v[:, i]), np.quantile(v[:, i], 0.05), np.quantile(v[:, i], 0.95))] for n, v in (("looking west", a), ("looking east", b))}
    print(k, out[k])
json.dump(dict(note="REAL tornado, Waurika OK 1976; middle, 5% and 95% from reading errors only", rows=out), open("results/waurika.json", "w"), indent=1)
