# Official hourly indexes (AirNow) and Open-Meteo's air forecast at the same stations. Each file is read once and only its indexes are kept.
import csv, io, json, os, random, sys, time, urllib.parse, urllib.request, datetime as dt
from concurrent.futures import ThreadPoolExecutor
B = "https://s3-us-west-1.amazonaws.com/files.airnowtech.org/airnow"
PERIODS = {"plains and lakes smoke 2025": ("2025-06-01", "2025-06-09"), "october 2025": ("2025-10-06", "2025-10-14"),
           "northeast smoke 2023": ("2023-06-03", "2023-06-11"), "midwest smoke 2023": ("2023-06-25", "2023-07-02"), "west fires 2024": ("2024-07-23", "2024-07-31"),
           "los angeles fires 2025": ("2025-01-06", "2025-01-14"), "april 2026": ("2026-04-12", "2026-04-20"), "december 2026": ("2026-12-10", "2026-12-18")}
BOX = {"plains and lakes smoke 2025": (39, -104, 49.3, -80), "northeast smoke 2023": (37, -84, 46, -69), "midwest smoke 2023": (37, -97, 47.5, -78), "west fires 2024": (35, -125, 49.5, -105), "los angeles fires 2025": (32.4, -120.5, 35.8, -115.5)}
num = lambda v: int(float(v)) if v not in ("", None) else None
def hour(t):
    for k in range(3):
        try: text = urllib.request.urlopen(f"{B}/{t:%Y}/{t:%Y%m%d}/HourlyAQObs_{t:%Y%m%d%H}.dat", timeout=60).read().decode("utf-8", "replace"); break
        except Exception as e:
            if k == 2: return t, None  # that hour is missing
            time.sleep(3)
    return t, [(r["AQSID"], round(float(r["Latitude"]), 4), round(float(r["Longitude"]), 4), num(r["PM25_AQI"]), num(r["OZONE_AQI"]), num(r["PM10_AQI"]), num(r["NO2_AQI"])) for r in csv.DictReader(io.StringIO(text)) if r["CountryCode"] == "US" and (r["PM25_AQI"] or r["OZONE_AQI"] or r["PM10_AQI"] or r["NO2_AQI"])]
for name, (a, b) in PERIODS.items():
    out = name.replace(" ", "-") + ".json"
    if os.path.exists(out): continue
    a, b = dt.datetime.fromisoformat(a), dt.datetime.fromisoformat(b); hours = [a + dt.timedelta(hours=h) for h in range(int((b - a).total_seconds() // 3600))]
    sites, obs, missing = {}, {}, 0
    with ThreadPoolExecutor(4) as ex:
        for t, rows in ex.map(hour, hours):
            if rows is None: missing += 1; continue
            for k, la, lo, *v in rows: sites[k] = (la, lo); obs.setdefault(k, {})[t.strftime("%Y-%m-%dT%H:00")] = v
    s, w, n, e = BOX.get(name, (24.5, -124.8, 49.3, -66.9))
    ids = sorted(k for k, (la, lo) in sites.items() if s < la < n and w < lo < e and sum(v[0] is not None for v in obs[k].values()) > len(hours) * .6)
    random.Random(24).shuffle(ids); ids = sorted(ids[:220]); model = {}
    for i in range(0, len(ids), 40):
        part = ids[i:i + 40]; q = {"latitude": ",".join(str(sites[k][0]) for k in part), "longitude": ",".join(str(sites[k][1]) for k in part), "hourly": "us_aqi,us_aqi_pm2_5,pm2_5", "start_date": f"{a:%Y-%m-%d}", "end_date": f"{b:%Y-%m-%d}", "timezone": "UTC"}
        for k in range(4):
            try: j = json.load(urllib.request.urlopen("https://air-quality-api.open-meteo.com/v1/air-quality?" + urllib.parse.urlencode(q), timeout=90)); break
            except Exception as err: print(err); time.sleep(65)
        for k, m in zip(part, j if isinstance(j, list) else [j]): model[k] = m["hourly"]
        time.sleep(15)
    json.dump({"sites": sites, "picked": ids, "obs": obs, "model": model}, open(out, "w")); print(name, len(hours), "hours", missing, "missing", len(sites), "stations", len(ids), "picked", flush=True)
