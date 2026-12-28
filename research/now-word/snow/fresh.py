"""RULE-2022.md, counted: `fresh.py <folder of get.py> 2022`."""
import json, count
L = [l for l in count.looks(json.load(open("nbm-2022.json"))) if l[6] == "snow" and l[7] > 1 and l[12] >= .1 and l[9] != "none"]
snow = lambda l: l[9] == "snow"
for name, lo, hi, a, b, x, y in (("1 to 2, new", 1, 2, 0, 20, 0, 20), ("1 to 2, older", 1, 2, 0, 20, 20, 61), ("1 to 2", 1, 2, 20, 41, 0, 61), ("2 to 3", 2, 3, 0, 20, 0, 61), ("2 to 3", 2, 3, 20, 41, 0, 61),
        ("up to 1, older", -99, 1, 0, 20, 20, 61), ("up to 1, older", -99, 1, 20, 41, 20, 61), ("up to 1, new", -99, 1, 0, 20, 0, 20), ("up to 1, new", -99, 1, 20, 41, 0, 20), ("above 3", 3, 99, 0, 41, 0, 61)):
    q = [l for l in L if a <= l[3] < b and lo < l[8] <= hi and x <= l[5] < y]
    count.line(f"{a}-{b} km, {name}: snow", q, snow); count.line("     rain alone", q, lambda l: l[9] == "rain")
# Found by a reader after the first count: far airports under a warm forecast.
for a, b, lo, hi in ((0, 20, 3, 99), (20, 41, 1, 3), (20, 41, 3, 4), (20, 41, 4, 99)):
    for ca, cb in ((-99, 1), (1, 2)):
        count.line(f"{a}-{b} km, forecast {lo} to {hi}, airport {ca} to {cb}: snow", [l for l in L if a <= l[3] < b and lo < l[7] <= hi and ca < l[8] <= cb], snow)
