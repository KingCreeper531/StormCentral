"""Pairs of stations under 10 km apart. Needs the Aviation Weather Center's two files of all stations and all reports."""
import json, csv, math, sys, re
stations, reports = sys.argv[1:3]
sensor = set()
for line in open(reports):
    m = re.match(r'"(?:METAR |SPECI )?(K[A-Z0-9]{3}) .*? AO2A?\b[^"]*"', line)
    if m and "PWINO" not in line: sensor.add(m[1])
S = [(s["icaoId"], s["lat"], s["lon"], s.get("elev")) for s in json.load(open(stations)) if s["icaoId"] in sensor and 24 < s["lat"] < 50 and -125 < s["lon"] < -66]
km = lambda a, b: 111.2 * math.hypot(a[1] - b[1], (a[2] - b[2]) * math.cos(math.radians(a[1])))
P, used = [], set()
for d, a, b in sorted((km(a, b), a, b) for i, a in enumerate(S) for b in S[i + 1:] if abs(a[1] - b[1]) < 0.1 and km(a, b) < 10):
    if a[0] in used or b[0] in used: continue
    used |= {a[0], b[0]}
    P.append((a, b, round(d, 1)))
json.dump(P, open("pairs.json", "w"))
print(len(P), "pairs")
