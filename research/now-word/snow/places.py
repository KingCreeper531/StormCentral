"""56 places by lot, with the airports near each. Needs the Aviation Weather Center's two files of all reports and all stations."""
import gzip, json, math, random, re, sys
reports, stations = sys.argv[1:3]
ok = set()
for line in gzip.open(reports, "rt"):
    m = re.match(r'"(?:METAR |SPECI )?(K[A-Z]{3}) .*? AO2A?\b[^"]*"', line)
    if m and "PWINO" not in line: ok.add(m[1])
S = [(s["icaoId"], s["lat"], s["lon"], s["elev"]) for s in json.load(gzip.open(stations)) if s["icaoId"] in ok and s.get("elev") is not None and s["elev"] < 3500 and 38 <= s["lat"] < 50 and -125 < s["lon"] < -66]
# Where snow falls most winters: not the lowlands along the Pacific.
S = [s for s in S if s[2] > -117 or s[3] > 400]
km = lambda a, b: 111.2 * math.hypot(a[1] - b[1], (a[2] - b[2]) * math.cos(math.radians((a[1] + b[1]) / 2)))
near = {}
for a in S: near[a[0]] = sorted((round(km(a, b), 1), b[0], b[3] - a[3]) for b in S if b is not a and abs(b[1] - a[1]) < .4 and km(a, b) <= 40 and abs(b[3] - a[3]) <= 500)
r = random.Random(28); by = {s[0]: s for s in S}; out, used = [], set()
kinds = {"under 10 km": lambda n: n[0][0] < 10, "10 to 20": lambda n: 10 <= n[0][0] < 20, "20 to 30": lambda n: 20 <= n[0][0] < 30, "30 to 40": lambda n: 30 <= n[0][0] <= 40, "airport 150 m higher or more": lambda n: n[0][2] >= 150}
for kind, fits in sorted(kinds.items(), key=lambda x: -len(x[0])):
    q = [k for k, n in near.items() if n and fits(n)]; r.shuffle(q); c = 0
    for k in q:
        if k in used or c == 12: continue
        used.add(k); c += 1; out.append({"kind": kind, "place": by[k], "near": [(n[1], n[0], n[2]) for n in near[k][:3]]})
    print(kind, len(q), "to choose from,", c, "drawn")
json.dump(out, open("places.json", "w"))
print(len(out), "places,", len({x for p in out for x in [p["place"][0], *(n[0] for n in p["near"])]}), "stations")
