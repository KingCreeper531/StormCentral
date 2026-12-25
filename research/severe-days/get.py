"""The fields of RULES.md for each run and day ahead, every member, on the half-degree points of a box around the lower 48.
usage, in the data folder: get.py days.txt 3,5,7    (one date a line; what is there already isn't loaded again)"""
import concurrent.futures as cf, datetime as dt, multiprocessing as mp, os, sys, time, urllib.error, urllib.request
import eccodes as ec, numpy as np

B = "https://noaa-gefs-retrospective.s3.amazonaws.com/GEFSv12/reforecast"
FIELDS = [
    ("cape", "cape_sfc", "CAPE:surface"), ("cin", "cin_sfc", "CIN:surface"), ("srh", "hlcy_hgt", "HLCY:3000-0 m above ground"),
    ("pwat", "pwat_eatm", "PWAT:entire atmosphere (considered as a single layer)"), ("t2", "tmp_2m", "TMP:2 m above ground"),
    ("q2", "spfh_2m", "SPFH:2 m above ground"), ("u10", "ugrd_hgt", "UGRD:10 m above ground"), ("v10", "vgrd_hgt", "VGRD:10 m above ground"),
    ("msl", "pres_msl", "PRES:mean sea level"), ("u850", "ugrd_pres", "UGRD:850 mb"), ("v850", "vgrd_pres", "VGRD:850 mb"),
    ("u500", "ugrd_pres_abv700mb", "UGRD:500 mb"), ("v500", "vgrd_pres_abv700mb", "VGRD:500 mb"),
    ("t700", "tmp_pres_abv700mb", "TMP:700 mb"), ("t500", "tmp_pres_abv700mb", "TMP:500 mb"), ("rain", "apcp_sfc", "APCP:surface"),
]
NAMES = [f[0] for f in FIELDS]
MEMBERS = ["c00", "p01", "p02", "p03", "p04"]
LAT, LON = np.arange(50, 23.9, -0.5), np.arange(-125, -66.4, 0.5)
IY, IX = np.round((90 - LAT) * 4).astype(int), np.round((LON + 360) * 4).astype(int)


def get(url, headers={}):
    for k in range(8):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=40).read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 404): return None
        except Exception:
            pass
        time.sleep(min(8, 1.5**k))


def decode(message):
    h = ec.codes_new_from_message(message)
    ec.codes_set(h, "missingValue", -9e9)
    a = ec.codes_get_values(h)
    ec.codes_release(h)
    a = np.where(a < -8e9, np.nan, a)
    if a.size == 361 * 720: return a.reshape(361, 720)[np.ix_(IY // 2, IX // 2)].astype("f4")
    a = a.reshape(721, 1440)
    # The mean of the nine quarter-degree points around each half-degree one.
    return (sum(a[np.ix_(IY + i, IX + j)] for i in (-1, 0, 1) for j in (-1, 0, 1)) / 9).astype("f4")


def load(url, a, e):
    b = get(url, {"Range": f"bytes={a}-{e}"})
    return (len(b), decode(b)) if b else (0, None)


def fields(day, todo, pool):
    """Each day ahead: member x field x time x lat x lon."""
    run = f"{day:%Y%m%d}00"
    at = lambda m, f: f"{B}/{day:%Y}/{run}/{m}/Days%3A1-10/{f[1]}_{run}_{m}.grib2"
    index = {(m, f): pool.submit(get, at(m, f) + ".idx") for m in MEMBERS for f in FIELDS}
    jobs = []
    for (m, f), q in index.items():
        lines = (q.result() or b"").decode().splitlines()
        for l in todo:
            for t in range(3):  # 18, 00 and 06 UTC
                h = 24 * l - 6 + 6 * t
                want = f":{f[2]}:" + (f"{h-6}-{h} hour acc fcst:" if f[0] == "rain" else f"{h} hour fcst:")
                for i, x in enumerate(lines):
                    if want in x:
                        a, e = int(x.split(":")[1]), int(lines[i + 1].split(":")[1]) - 1 if i + 1 < len(lines) else ""
                        jobs.append(((l, MEMBERS.index(m), NAMES.index(f[0]), t), pool.submit(load, at(m, f), a, e)))
                        break
    out = {l: np.full((5, len(FIELDS), 3, len(IY), len(IX)), np.nan, "f4") for l in todo}
    size = 0
    for (l, m, f, t), q in jobs:
        n, a = q.result()
        size += n
        if a is not None: out[l][m, f, t] = a
    for l, o in out.items():
        o[:, NAMES.index("msl")] = (o[:, NAMES.index("msl")] - 1e5) / 10  # to fit in 16 bits
        o[:, NAMES.index("q2")] *= 1000
    return out, f"{size/1e6:.0f} MB, missing {np.mean([np.isnan(o).mean() for o in out.values()]):.3f}"


def one(day, leads, pool):
    todo = [l for l in leads if not os.path.exists(f"d/{day:%Y%m%d}_{l}.npz")]
    if not todo: return None
    out, said = fields(day, todo, pool)
    for l, o in out.items():
        p = f"d/{day:%Y%m%d}_{l}"
        np.savez_compressed(p + ".tmp.npz", v=o.astype("f2"))
        os.rename(p + ".tmp.npz", p + ".npz")
    return said


def part(k):
    """Every fourth run: each process loads and decodes its own."""
    with cf.ThreadPoolExecutor(24) as pool:
        for day in DAYS[k::4]:
            t = time.time()
            try:
                said = one(day, LEADS, pool)
            except Exception as e:
                said = repr(e)[:200]
            if said: print(day, said, f"{time.time()-t:.0f} s", flush=True)


if __name__ == "__main__":
    os.makedirs("d", exist_ok=True)
    DAYS = [dt.date.fromisoformat(x.strip()) for x in open(sys.argv[1]) if x.strip()]
    LEADS = [int(x) for x in sys.argv[2].split(",")]
    jobs = [mp.Process(target=part, args=(k,)) for k in range(4)]
    for j in jobs: j.start()
    for j in jobs: j.join()
