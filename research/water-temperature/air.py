import csv, io, json, math, os, time, urllib.request, urllib.parse
J = json.load(open("pick.json")); A = [(f["id"], f["geometry"]["coordinates"][1], f["geometry"]["coordinates"][0], f["properties"]["network"]) for f in json.load(open("azos.json"))["features"] if f["properties"].get("network", "").endswith("_ASOS") and f["properties"].get("country") == "US" and not f["properties"].get("archive_end")]
def km(a, b): r = math.radians; return 12742 * math.asin(math.sqrt(math.sin(r(b[1] - a[1]) / 2) ** 2 + math.cos(r(a[1])) * math.cos(r(b[1])) * math.sin(r(b[2] - a[2]) / 2) ** 2))
near = {p[0]: min(((km(p, a), a) for a in A if abs(a[1] - p[1]) < 1.5), default=None) for p in J["pick"]}; near = {k: v for k, v in near.items() if v and v[0] <= 50}
nets = {}
for d, a in near.values(): nets.setdefault(a[3], set()).add(a[0])
T = {}; print(len(near), "with an airport within 50 km;", len(nets), "networks", flush=True)
for n, s in sorted(nets.items()):
    q = {"sts": "2026-01-01", "ets": "2026-12-23", "network": n, "stations": ",".join(sorted(s)), "var": "max_temp_f,min_temp_f", "format": "csv"}
    for k in range(4):
        try: t = urllib.request.urlopen("https://mesonet.agron.iastate.edu/cgi-bin/request/daily.py?" + urllib.parse.urlencode(q, safe=","), timeout=100).read().decode(); break
        except Exception as e: t = ""; print(n, e, flush=True); time.sleep(8)
    for r in csv.DictReader(io.StringIO(t)):
        try: T.setdefault(r["station"], {})[r["day"]] = ((float(r["max_temp_f"]) + float(r["min_temp_f"])) / 2 - 32) / 1.8
        except ValueError: pass
    time.sleep(1)
json.dump({"near": {k: [round(d, 1), a[0]] for k, (d, a) in near.items()}, "daily": T}, open("air.json", "w")); print(len(T), "airports")
