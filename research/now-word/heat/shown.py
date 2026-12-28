"""Shown after the count: which places carry the error, rain and snow under 10 km, and all of it without the places whose own thermometer is off."""
from heat import *
by = C.defaultdict(list)
for l in L: by[l["x"], l["m"]].append(l["F"] - l["own"])
bad = {k for k, v in by.items() if abs(st.mean(v)) >= 3}
print("\nPlace and month, forecast less own, 2 or more on average:", {k: round(st.mean(v), 1) for k, v in by.items() if abs(st.mean(v)) >= 2})
G = [l for l in L if (l["x"], l["m"]) not in bad]
table("Under 10 km, rain or snow at the airport", [l for l in G if l["km"] < 10 and l["wet"]])
table("Under 10 km, dry there", [l for l in G if l["km"] < 10 and not l["wet"]])
table("10 to 20 km, rain or snow there", [l for l in G if l["km"] >= 10 and l["wet"]])
table("Under 20 km, rain or snow there", [l for l in G if l["wet"]])
w = [l for l in G if l["wet"]]
for lo, hi in ((0, 1), (1, 2), (2, 3), (3, 5), (5, 99)):
    q = [l for l in w if lo <= abs(l["C"] - l["F"]) < hi]
    if q: print(f"  wet, {lo} to {hi} apart: C nearer in {ci(q, lambda l: 100 * (err(l, 'C') < err(l, 'F')))} n={len(q)}")
q = [l for l in G if l["after"] and l["wet"]]
for i, k in enumerate((1, 2, 3, 6)):
    s = [(l["m"], l["day"], l["after"][i][1], l["after"][i][2], l["off"]) for l in q if l["after"][i][2] is not None]
    print(f"  wet, +{k} h:", " ".join(f"{c / 10}: {st.mean(abs(f + c / 10 * o - own) for _, _, f, own, o in s):.2f}" for c in range(0, 11, 2)), len(s))
