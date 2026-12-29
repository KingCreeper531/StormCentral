"""HRRR and Blend at the places, both runs two hours old, 0 to 6 hours ahead: temperature and dew point. In the data folder: grid.py choosing | closed ("closed" only when chosen.json is pushed).
Writes grid/<part>/<hour>.json {"hrrr"|"nbm": {"t"|"d": {place: [°C, 7 hours]}}} and points.json. On the base of ../canada-heat/scripts/grid.py."""
import datetime as D, json, os, subprocess, sys, time, urllib.request as U
from concurrent.futures import ThreadPoolExecutor
import eccodes as E
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from lot import LOT
part = sys.argv[1]
if part == "closed" and subprocess.run("git fetch -q && git ls-files --error-unmatch chosen.json count.py && git diff --quiet origin/forecast-proof-data -- .", shell=True, cwd=HERE).returncode: raise SystemExit("closed: the choice isn't pushed")
P = json.load(open(HERE + "/places.json")); H = {p["id"]: p["elev"] for p in P}
out = f"grid/{part}"; os.makedirs(out, exist_ok=True)
POINTS = json.load(open("points.json")) if os.path.exists("points.json") else {}
WHERE = {"hrrr": lambda t, f: f"https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{t:%Y%m%d}/conus/hrrr.t{t:%H}z.wrfsfcf{f:02}.grib2",
         "nbm": lambda t, f: f"https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.{t:%Y%m%d}/{t:%H}/core/blend.t{t:%H}z.core.f{f:03}.co.grib2"}
def ask(url, a=None, b=None):
    for wait in (2, 10, 30, 90, 0):
        try: return U.urlopen(U.Request(url, headers={"User-Agent": "weather-page-test", **({"Range": f"bytes={a}-{b}"} if b else {})}), timeout=90).read()
        except Exception as e:
            if "404" in repr(e) or not wait: raise
            time.sleep(wait)
def fields(url, wanted, ahead):
    x = [l.split(":") for l in ask(url + ".idx").decode().split("\n") if l]; o = []
    for what, level in wanted:
        k = next(i for i, r in enumerate(x) if r[3] == what and r[4] == level and (ahead is None or r[5] == f"{ahead} hour fcst") and not any("std dev" in c or "prob" in c for c in r[5:]))
        o.append(ask(url, int(x[k][1]), int(x[k + 1][1]) - 1))
    return o
TD = [("TMP", "2 m above ground"), ("DPT", "2 m above ground")]
def get(h):
    run = D.datetime.fromtimestamp(h - 7200, D.timezone.utc)
    try: return h, {m: [fields(w(run, a + 2), TD, a + 2) for a in range(7)] for m, w in WHERE.items()}
    except Exception as e: return h, repr(e)[:100]
def read(blob, m):
    g = E.codes_new_from_message(blob); key = f"{m}-{E.codes_get(g, 'Nx')}x{E.codes_get(g, 'Ny')}"
    if key not in POINTS:
        wide, back = E.codes_get(g, "Nx"), E.codes_get(g, "alternativeRowScanning"); POINTS[key] = {}
        for p in P:
            n = E.codes_grib_find_nearest(g, p["lat"], p["lon"])[0]; row, col = divmod(n.index, wide)
            POINTS[key][p["id"]] = {"i": row * wide + (wide - 1 - col if back and row % 2 else col), "km": round(n.distance, 2)}
        if m == "hrrr":
            z, land = (E.codes_get_values(E.codes_new_from_message(b)) for b in fields(WHERE[m](D.datetime(2026, 12, 1, 12), 1), [("HGT", "surface"), ("LAND", "surface")], None))
            for s, q in POINTS[key].items():
                if not (land[q["i"]] > .5 and abs(z[q["i"]] - H[s]) <= 100):
                    dry = [i for i in (q["i"] + a * wide + b for a in (-1, 0, 1) for b in (-1, 0, 1)) if land[i] > .5]
                    if dry: q["instead"] = q["i"]; q["i"] = min(dry, key=lambda i: abs(z[i] - H[s]))
                q["m"] = round(float(z[q["i"]]), 1)
        json.dump(POINTS, open("points.json", "w"), indent=0)
    v = E.codes_get_values(g); miss = E.codes_get(g, "missingValue"); E.codes_release(g)
    return {s: None if q["km"] > 5 or v[q["i"]] == miss else round(float(v[q["i"]]) - 273.15, 2) for s, q in POINTS[key].items()}
todo = [h for h in LOT[part] if not os.path.exists(f"{out}/{h}.json")]
with ThreadPoolExecutor(4) as pool:
    for a in range(0, len(todo), 4):
        for h, got in pool.map(get, todo[a:a + 4]):
            if isinstance(got, str): print("left out", h, got, flush=True); continue
            o = {}
            for m, bs in got.items():
                r = [[read(b, m) for b in pair] for pair in bs]
                o[m] = {k: {s: [x[j][s] for x in r] for s in H} for j, k in enumerate("td")}
            json.dump(o, open(f"{out}/{h}.part", "w")); os.rename(f"{out}/{h}.part", f"{out}/{h}.json")
        if a % 20 == 0: print(a + 4, "of", len(todo), flush=True)
print("DONE", len([f for f in os.listdir(out) if f.endswith("json")]), flush=True)
