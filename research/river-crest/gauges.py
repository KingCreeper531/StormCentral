"""Which gauges have a flood stage. Needs, in $RC: nwps_list.json (nwps_list.py), att/ and zipdir.json. One question at a time, a second apart; an answer is kept and never asked for twice.
Crests the weather service lists of 2022 and later are dropped unread."""
import csv, json, math, os, time, urllib.error, urllib.request

RC = os.environ["RC"]
os.chdir(RC)
listed = [v for v in json.load(open("nwps_list.json")).values() if v[4] != "not_defined"]
have = {k.split("/")[1][:-10] for k in json.load(open("zipdir.json")) if k.endswith("_hourly.nc")}
near = {}
for v in listed:
    near.setdefault((round(v[1], 1), round(v[2], 1)), []).append(v)
want = []
for r in csv.DictReader(open("att/attributes/attributes_gageii_BasinID.csv", encoding="latin1")):
    km2, lat, lon = float(r["DRAIN_SQKM"]), float(r["LAT_GAGE"]), float(r["LNG_GAGE"])
    if r["STAID"] not in have or km2 > 2000:
        continue
    around = [v for a in (-0.1, 0, 0.1) for b in (-0.1, 0, 0.1) for v in near.get((round(round(lat, 1) + a, 1), round(round(lon, 1) + b, 1)), [])]
    if any(math.hypot((v[1] - lat) * 111.2, (v[2] - lon) * 111.2 * math.cos(math.radians(lat))) < 1.5 for v in around):
        want.append([r["STAID"], km2, lat, lon, r["HUC02"], r["STANAME"]])
print(len(listed), "with flood stages;", len(have), "with levels;", len(want), "to ask", flush=True)
out = json.load(open("stages.json")) if os.path.exists("stages.json") else {}
for n, (sid, km2, lat, lon, huc, name) in enumerate(want):
    if sid in out:
        continue
    for k in range(4):
        try:
            g = json.load(urllib.request.urlopen(f"https://api.water.noaa.gov/nwps/v1/gauges/{sid}", timeout=60))
            f = g.get("flood") or {}
            c = f.get("categories") or {}
            stage = lambda x: (c.get(x) or {}).get("stage")
            past = [[x["occurredTime"], x["stage"]] for x in ((f.get("crests") or {}).get("historic") or []) if "2008" <= x["occurredTime"][:4] <= "2021"]
            out[sid] = {"lid": g["lid"], "km2": km2, "lat": lat, "lon": lon, "huc": huc, "name": name, "unit": f.get("stageUnits"), "action": stage("action"), "minor": stage("minor"), "moderate": stage("moderate"), "major": stage("major"), "past": past, "forecast": bool((g.get("pedts") or {}).get("forecast"))}
            break
        except urllib.error.HTTPError as e:
            if e.code == 404:
                out[sid] = None
                break
            time.sleep(10)
        except Exception as e:
            print(sid, e, flush=True)
            time.sleep(10)
    time.sleep(1)
    if n % 50 == 0:
        json.dump(out, open("stages.json", "w"))
        print(n, len(out), flush=True)
json.dump(out, open("stages.json", "w"))
print("DONE", len(out), sum(bool(v and v["minor"] and v["minor"] > 0 and v["unit"] == "ft") for v in out.values()))
