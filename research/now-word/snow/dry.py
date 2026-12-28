"""RULE-DRY.md, counted: `dry.py <folder of get.py>`."""
import json, sys, count
falls = lambda l: l[9] != "none"
for winters, blend in (((2022,), "nbm-2022.json"), ((2023, 2024), "nbm.json")):
    count.WINTERS = winters
    L = [l for l in count.looks(json.load(open(blend))) if l[6] == "snow" and l[12] < .1 and l[3] < 20]
    print("\nWinters", winters, "beside a dry forecast, anything fell at the place, of 100")
    for a, b in ((0, 10), (10, 20)):
        near = [l for l in L if a <= l[3] < b]
        count.line(f"{a}-{b} km, told of today (forecast up to 1)", [l for l in near if l[7] <= 1], falls)
        for lo, hi in ((-99, 1), (1, 2), (2, 3), (3, 99)):
            q = [l for l in near if l[7] > 1 and lo < l[8] <= hi]
            count.line(f"{a}-{b} km, forecast above 1, airport {lo} to {hi}", q, falls)
            count.line("     it was snow", [l for l in q if falls(l)], lambda l: l[9] == "snow")
            count.line("     report up to 15 min old", [l for l in q if l[5] <= 15], falls)
