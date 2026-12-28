"""RULE-AGE.md, counted: `age.py <folder of get.py>`."""
import json, count
L = [l for l in count.looks(json.load(open("nbm.json"))) if l[6] == "snow" and l[7] > 1 and l[12] >= .1 and l[9] != "none"]
snow = lambda l: l[9] == "snow"
for a, b in ((0, 20), (20, 41)):
    for lo, hi in ((-99, 1), (1, 2), (2, 3), (3, 99)):
        for x, y in ((0, 20), (20, 30), (30, 61), (0, 61)):
            count.line(f"{a}-{b} km, airport {lo} to {hi}, {x}-{y} min", [l for l in L if a <= l[3] < b and lo < l[8] <= hi and x <= l[5] < y], snow)
