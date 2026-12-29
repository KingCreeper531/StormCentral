"""The 60 places: the 26 of ../us-heat-rrfs and 34 of the forecast record's airports by lot. usage: places.py record/airports.json"""
import json, os, random, sys, time, urllib.request as U
H = os.path.dirname(os.path.abspath(__file__))
old = json.load(open(f"{H}/../us-heat-rrfs/places.json"))
have = {p["id"] for p in old}
rest = sorted((a for a in json.load(open(sys.argv[1])) if len(a["id"]) == 3 and a["id"].isalpha() and "K" + a["id"] not in have and 24 < a["lat"] < 50 and -125 < a["lon"] < -66), key=lambda a: a["id"])
new = sorted(random.Random(41).sample(rest, 34), key=lambda a: a["id"])
out = [dict(id=p["id"], lat=p["lat"], lon=p["lon"], elev=p["elev"], new=False) for p in old]
for a in new:  # the height as the Weather Service has it
    s = json.load(U.urlopen(U.Request(f"https://api.weather.gov/stations/K{a['id']}", headers={"User-Agent": "StormCentral (github.com/KingCreeper531/StormCentral)"}), timeout=60))
    lon, lat = s["geometry"]["coordinates"]; out.append(dict(id="K" + a["id"], lat=round(lat, 5), lon=round(lon, 5), elev=round(s["properties"]["elevation"]["value"]), new=True)); time.sleep(1.2)
json.dump(out, open(f"{H}/places.json", "w"), indent=0); print(len(out), [p["id"] for p in out[26:]])
