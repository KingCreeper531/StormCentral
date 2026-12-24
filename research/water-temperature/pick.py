import json, math, random
D = [x for x in json.load(open("tw.json"))["data"] if 28 <= x["value"] <= 100 and 24 < x["lat"] < 50 and -125 < x["lon"] < -66 and x["utc_valid"] >= "2026-12-24T04"]
P = [(x["station"], x["lat"], x["lon"]) for x in D]
def km(a, b): r = math.radians; return 12742 * math.asin(math.sqrt(math.sin(r(b[1] - a[1]) / 2) ** 2 + math.cos(r(a[1])) * math.cos(r(b[1])) * math.sin(r(b[2] - a[2]) / 2) ** 2))
random.Random(24).shuffle(P); seen = {}; pick = []
for p in P:
    k = (int(p[1] // 2), int(p[2] // 2)); seen[k] = seen.get(k, 0) + 1
    if seen[k] <= 2: pick.append(p)
pick = pick[:200]; near = {}
for p in pick:
    o = sorted((km(p, q), q[0]) for q in P if q[0] != p[0] and abs(q[1] - p[1]) < .7); near[p[0]] = [(round(d, 1), s) for d, s in o if .3 < d <= 65][:3]
ask = sorted({p[0] for p in pick} | {s for v in near.values() for _, s in v}); json.dump({"pick": pick, "near": near, "ask": ask}, open("pick.json", "w")); print(len(P), len(pick), len(ask), sum(1 for v in near.values() if v and v[0][0] <= 40))
