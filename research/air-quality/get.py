# Official hourly AQI (AirNow) and Open-Meteo's model for the same stations, for a few days.
import csv, io, json, sys, time, urllib.request, urllib.parse, os, random, datetime as dt
from concurrent.futures import ThreadPoolExecutor
B = "https://s3-us-west-1.amazonaws.com/files.airnowtech.org/airnow"
def day_hours(a, b):
    t = a
    while t < b: yield t; t += dt.timedelta(hours=1)
def one(t):
    f = f"obs/{t:%Y%m%d%H}.csv"
    if not os.path.exists(f):
        try: d = urllib.request.urlopen(f"{B}/{t:%Y}/{t:%Y%m%d}/HourlyAQObs_{t:%Y%m%d%H}.dat", timeout=40).read()
        except Exception as e: return f"{t} {e}"
        open(f, "wb").write(d)
    return None
def main(name, a, b, box, n):
    os.makedirs("obs", exist_ok=True); a, b = dt.datetime.fromisoformat(a), dt.datetime.fromisoformat(b)
    with ThreadPoolExecutor(6) as ex: bad = [x for x in ex.map(one, day_hours(a, b)) if x]
    print("missing", bad[:3], len(bad)); sites = {}; obs = []
    for t in day_hours(a, b):
        f = f"obs/{t:%Y%m%d%H}.csv"
        if not os.path.exists(f): continue
        for r in csv.DictReader(io.StringIO(open(f, encoding="utf-8", errors="replace").read())):
            if r["CountryCode"] != "US" or not r["PM25_AQI"]: continue
            la, lo = float(r["Latitude"]), float(r["Longitude"])
            if not (box[0] < la < box[2] and box[1] < lo < box[3]): continue
            sites[r["AQSID"]] = (la, lo); obs.append((r["AQSID"], t.isoformat(), int(r["PM25_AQI"]), r["PM25"], r["PM25_Measured"], r["OZONE_AQI"], r["PM10_AQI"]))
    ids = sorted(sites); random.Random(24).shuffle(ids); ids = sorted(ids[:n]); model = {}
    for i in range(0, len(ids), 50):
        part = ids[i:i + 50]; q = {"latitude": ",".join(f"{sites[k][0]:.3f}" for k in part), "longitude": ",".join(f"{sites[k][1]:.3f}" for k in part), "hourly": "us_aqi,us_aqi_pm2_5,pm2_5", "start_date": f"{a - dt.timedelta(days=1):%Y-%m-%d}", "end_date": f"{b - dt.timedelta(hours=1):%Y-%m-%d}", "timezone": "UTC"}
        for k in range(4):
            try: j = json.load(urllib.request.urlopen("https://air-quality-api.open-meteo.com/v1/air-quality?" + urllib.parse.urlencode(q), timeout=60)); break
            except Exception as e: print(e); time.sleep(20)
        for k, m in zip(part, j if isinstance(j, list) else [j]): model[k] = m["hourly"]
        time.sleep(3)
    json.dump({"sites": sites, "picked": ids, "obs": obs, "model": model}, open(name + ".json", "w")); print(name, len(sites), "stations", len(ids), "picked", len(obs), "hours")
if __name__ == "__main__":
    which = sys.argv[1]
    E = {"ny2023": ("2023-06-05", "2023-06-10", (38, -82, 45, -70), 150), "la2025": ("2025-01-07", "2025-01-12", (32.5, -120, 35.5, -115.5), 60), "now": ("2026-12-18", "2026-12-23", (24, -125, 49.5, -66), 200)}
    main(which, *E[which])
