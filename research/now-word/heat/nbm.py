"""The National Blend at the places for RULE.md's hours by lot, one run each: writes nbm.json, hour > place > [°C at -1, 0, 1, 2, 3 and 6 hours]."""
import datetime as D, json, os, random, time, urllib.request as U
from concurrent.futures import ThreadPoolExecutor
import eccodes as E
at = {p["place"][0]: p["place"][1:3] for p in json.load(open("../snow/places.json"))}
r = random.Random(29); H = []
for m, days in ((1, 31), (4, 30), (7, 31), (10, 31)):
    a = int(D.datetime(2024, m, 1, tzinfo=D.timezone.utc).timestamp()); H += [a + 3600 * h for h in sorted(r.sample(range(3, days * 24 - 9), 100))]
done = json.load(open("nbm.json")) if os.path.exists("nbm.json") else {}
base = "https://noaa-nbm-grib2-pds.s3.amazonaws.com/"
def ask(url, part=None):
    for wait in (2, 10, 30, 0):
        try: return U.urlopen(U.Request(url, headers={"User-Agent": "weather-page-test", **({"Range": f"bytes={part[0]}-{part[1]}"} if part else {})}), timeout=90).read()
        except Exception as e:
            if "404" in repr(e) or not wait: raise
            time.sleep(wait)
def one(h):
    run, out = D.datetime.fromtimestamp(h - 7200, D.timezone.utc), []
    try:
        for ahead in (1, 2, 3, 4, 5, 8):
            url = f"{base}blend.{run:%Y%m%d}/{run:%H}/core/blend.t{run:%H}z.core.f{ahead:03}.co.grib2"
            idx = [x.split(":") for x in ask(url + ".idx").decode().split("\n") if x]
            k = next(i for i, x in enumerate(idx) if x[3] == "TMP" and x[4] == "2 m above ground" and (len(x) < 7 or not x[6]))
            out.append(ask(url, (int(idx[k][1]), int(idx[k + 1][1]) - 1)))
        return h, out
    except Exception as e: return h, repr(e)[:80]
near = {}
def values(blob):
    g = E.codes_new_from_message(blob)
    if not near:
        # Every second row of the grid runs from east to west (../snow/nbm.py).
        wide, back = E.codes_get(g, "Nx"), E.codes_get(g, "alternativeRowScanning")
        for s, (la, lo) in at.items():
            row, col = divmod(E.codes_grib_find_nearest(g, la, lo)[0].index, wide)
            near[s] = row * wide + (wide - 1 - col if back and row % 2 else col)
    v = E.codes_get_values(g); E.codes_release(g)
    return {s: round(float(v[i]) - 273.15, 2) for s, i in near.items()}
todo = [h for h in H if str(h) not in done]
with ThreadPoolExecutor(8) as pool:
    for n, (h, got) in enumerate(pool.map(one, todo)):
        if isinstance(got, str): print(h, got, flush=True); continue
        f = [values(b) for b in got]; done[str(h)] = {s: [x[s] for x in f] for s in at}
        if n % 25 == 0: json.dump(done, open("nbm.json", "w")); print(n, flush=True)
json.dump(done, open("nbm.json", "w")); print("DONE", len(done))
