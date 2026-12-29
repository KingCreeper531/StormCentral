"""HRRR and National Blend at the places for the hours by lot, the runs two hours old. Usage, in the data folder: grid.py choosing | closed | today (RRFS in place of the HRRR) | today hrrr | today late (the RRFS as Open-Meteo has it: every sixth hour's run, 10 to 15 hours old).
Writes grid/<part>/<hour>.json: {"hrrr"|"nbm": {place: [°C at -1, 0, 1, 2, 3 and 6 hours]}} and grid/points.json: distance of the point used and the map's height there."""
import datetime as D, json, os, sys, time, urllib.request as U
from concurrent.futures import ThreadPoolExecutor
import eccodes as E
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lot import LOT
part = sys.argv[1]; assert part in ("choosing", "closed", "today")
P = {p["id"]: (p["lat"], p["lon"]) for p in json.load(open("places.json"))}
H = {p["id"]: p["elev"] for p in json.load(open("places.json"))}
kind = sys.argv[2] if len(sys.argv) > 2 else ""; assert kind in ("", "hrrr", "late") and (part == "today" or not kind)
out = f"grid/{part}" + (f"-{kind}" if kind else ""); os.makedirs(out, exist_ok=True)
pf = "grid/points.json"; POINTS = json.load(open(pf)) if os.path.exists(pf) else {}
WHERE = {"hrrr": lambda t, f: f"https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{t:%Y%m%d}/conus/hrrr.t{t:%H}z.wrfsfcf{f:02}.grib2",
         "nbm": lambda t, f: f"https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.{t:%Y%m%d}/{t:%H}/core/blend.t{t:%H}z.core.f{f:03}.co.grib2"}
if part == "today" and kind != "hrrr": WHERE = {"rrfs": lambda t, f: f"https://noaa-rrfs-ops-pds.s3.amazonaws.com/rrfs.{t:%Y%m%d}/{t:%H}/rrfs.t{t:%H}z.2dfld.3km.f{f:03}.conus.grib2", "nbm": WHERE["nbm"]}
def ask(url, a=None, b=None):
    for wait in (2, 10, 30, 90, 0):
        try: return U.urlopen(U.Request(url, headers={"User-Agent": "weather-page-test", **({"Range": f"bytes={a}-{b}"} if b else {})}), timeout=90).read()
        except Exception as e:
            if "404" in repr(e) or not wait: raise
            time.sleep(wait)
def field(url, what, level, ahead=None):
    try: idx = ask(url + ".idx")
    except Exception as e:
        # Between the runs of every third hour the RRFS has only the files with quarters of an hour: the full hour stands in them, too.
        if "2dfld.3km.f" not in url or "404" not in repr(e): raise
        url = url.replace("3km.f", "3km.subh.f"); idx = ask(url + ".idx")
    x = [l.split(":") for l in idx.decode().split("\n") if l]
    k = next(i for i, r in enumerate(x) if r[3] == what and r[4] == level and (ahead is None or r[5] == f"{ahead} hour fcst") and not any("std dev" in c or "prob" in c for c in r[5:]))
    return ask(url, int(x[k][1]), int(x[k + 1][1]) - 1)
def get(h):
    run = D.datetime.fromtimestamp(h - 7200, D.timezone.utc)
    old = D.datetime.fromtimestamp((h - 10 * 3600) // 21600 * 21600, D.timezone.utc); more = (run - old).seconds // 3600
    try: return h, {m: [field(w(old, f + more), "TMP", "2 m above ground", f + more) if kind == "late" and m == "rrfs" else field(w(run, f), "TMP", "2 m above ground", f) for f in (1, 2, 3, 4, 5, 8)] for m, w in WHERE.items()}
    except Exception as e: return h, repr(e)[:100]
def read(blob, m):
    g = E.codes_new_from_message(blob); key = f"{m}-{E.codes_get(g, 'Nx')}x{E.codes_get(g, 'Ny')}"
    if key not in POINTS:
        # The Blend's grid runs backwards in every second row.
        wide, back = E.codes_get(g, "Nx"), E.codes_get(g, "alternativeRowScanning"); POINTS[key] = {}
        for s, (la, lo) in P.items():
            n = E.codes_grib_find_nearest(g, la, lo)[0]; row, col = divmod(n.index, wide)
            POINTS[key][s] = {"i": row * wide + (wide - 1 - col if back and row % 2 else col), "km": round(n.distance, 2)}
        if m != "nbm":
            # As Open-Meteo: the point itself if it is land and within 100 m of the place's height, else of the nine around it the land one nearest in height.
            u = WHERE[m](D.datetime(2026, 12, 1, 12) if m == "rrfs" else D.datetime(2021, 1, 15, 12), 1); z, land = (E.codes_get_values(E.codes_new_from_message(field(u, k, "surface"))) for k in ("HGT", "LAND"))
            for s, q in POINTS[key].items():
                if q["km"] > 5: continue
                fit = lambda i: land[i] > .5 and abs(z[i] - H[s])
                if not (land[q["i"]] > .5 and fit(q["i"]) <= 100):
                    nine = [q["i"] + a * wide + b for a in (-1, 0, 1) for b in (-1, 0, 1)]; dry = [i for i in nine if land[i] > .5]
                    if dry: q["instead"] = q["i"]; q["i"] = min(dry, key=lambda i: abs(z[i] - H[s]))
                q["m"] = round(float(z[q["i"]]), 1); q["land"] = bool(land[q["i"]] > .5)
        json.dump(POINTS, open(pf, "w"), indent=0)
    v = E.codes_get_values(g); miss = E.codes_get(g, "missingValue"); E.codes_release(g)
    return {s: None if q["km"] > 5 or v[q["i"]] == miss else round(float(v[q["i"]]) - 273.15, 2) for s, q in POINTS[key].items()}
todo = [h for q in LOT[part].values() for h in q if not os.path.exists(f"{out}/{h}.json")]
with ThreadPoolExecutor(3) as pool:
    for a in range(0, len(todo), 6):  # six hours at a time, so that no more than that waits in memory
        for h, got in pool.map(get, todo[a:a + 6]):
            if isinstance(got, str): print("left out", h, got, flush=True); continue
            f = {m: [read(b, m) for b in bs] for m, bs in got.items()}
            d = {m: {s: [x[s] for x in v] for s in P} for m, v in f.items()}
            json.dump(d, open(f"{out}/{h}.part", "w")); os.rename(f"{out}/{h}.part", f"{out}/{h}.json")
        print(a + 6, "of", len(todo), flush=True)
print("DONE", len(os.listdir(out)), flush=True)
