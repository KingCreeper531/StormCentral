"""The hours of RULE.md by lot, and the National Blend at the places for them: `nbm.py <folder of get.py>` writes nbm.json; a winter behind it is asked for alone and gets a file of its own. Keeps nothing of the fields."""
import json, os, random, sys, tempfile, time, urllib.request as U, datetime as D, collections as C
from concurrent.futures import ThreadPoolExecutor
import eccodes as E
import count
P = json.load(open("places.json")); at = {p["place"][0]: (p["place"][1], p["place"][2]) for p in P}
hours = {w: set() for w in count.WINTERS}
for l in count.looks():
    if l[6] == "snow" and l[8] > -2: hours[l[0]].add(l[13])
FILE = "nbm.json" if len(hours) > 1 else f"nbm-{count.WINTERS[0]}.json"
r = random.Random(28); H = []
for w in hours: q = sorted(hours[w]); print(w, len(q), "hours to draw from"); r.sample(q, min(400, len(q))); H += q  # the first 400 were by lot
done = json.load(open(FILE)) if os.path.exists(FILE) else {}
base = "https://noaa-nbm-grib2-pds.s3.amazonaws.com/"
def ask(url, part=None):
    for wait in (2, 10, 30, 0):
        try: return U.urlopen(U.Request(url, headers={"User-Agent": "weather-page-test", **({"Range": f"bytes={part[0]}-{part[1]}"} if part else {})}), timeout=90).read()
        except Exception as e:
            if "404" in repr(e) or not wait: raise
            time.sleep(wait)
def one(h):
    run = D.datetime.fromtimestamp(h - 7200, D.timezone.utc)
    url = f"{base}blend.{run:%Y%m%d}/{run:%H}/core/blend.t{run:%H}z.core.f002.co.grib2"
    try:
        idx = [x.split(":") for x in ask(url + ".idx").decode().split("\n") if x]
        out = {}
        for name, level, when in (("TMP", "2 m above ground", "2 hour fcst"), ("APCP", "surface", "1-2 hour acc fcst")):
            k = next(i for i, x in enumerate(idx) if x[3] == name and x[4] == level and x[5] == when and (len(x) < 7 or not x[6]))
            out[name] = ask(url, (int(idx[k][1]), int(idx[k + 1][1]) - 1 if k + 1 < len(idx) else ""))
        return h, out
    except Exception as e: return h, repr(e)[:80]
near = {}
def values(blob):
    g = E.codes_new_from_message(blob)
    if not near:
        # Every second row of the grid runs from east to west, which the search for the nearest point doesn't know.
        wide = E.codes_get(g, "Nx"); back = E.codes_get(g, "alternativeRowScanning")
        for s, (la, lo) in at.items():
            row, col = divmod(E.codes_grib_find_nearest(g, la, lo)[0].index, wide)
            near[s] = row * wide + (wide - 1 - col if back and row % 2 else col)
    v = E.codes_get_values(g); E.codes_release(g)
    return {s: float(v[i]) for s, i in near.items()}
todo = [h for h in H if str(h) not in done]; bad = 0
with ThreadPoolExecutor(10) as pool:
    for n, (h, got) in enumerate(pool.map(one, todo)):
        if isinstance(got, str): bad += 1; print(h, got, flush=True); continue
        t, p = values(got["TMP"]), values(got["APCP"])
        done[str(h)] = {s: [round(t[s] - 273.15, 2), round(p[s], 2)] for s in at if t[s] < 400 and p[s] < 900}
        if n % 50 == 0: json.dump(done, open(FILE, "w")); print(n, flush=True)
json.dump(done, open(FILE, "w")); print("DONE", len(done), "hours,", bad, "missing")
