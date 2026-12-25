"""
Draws the cases. Reads surveys, Storm Events, NOAA's list of rotation found by the radars' own computers (SWDI, nx3mda)
and the archive of warnings (Iowa State). No radar scan is read here.

  python cases.py <folder> <tornadoes.json>      writes cases.json beside this file
"""
import collections
import concurrent.futures as cf
import csv
import io
import json
import os
import sys
import time
import urllib.request

import numpy as np

from truth import day_of, place, storm_events

HERE = os.path.dirname(os.path.abspath(__file__))
OPEN = set(open(f"{HERE}/open-days.txt").read().split())
RADARS = json.load(open(f"{HERE}/radars.json"))
NAMES = sorted(RADARS)
AT = np.array([RADARS[n][:2] for n in NAMES], float)
MILE = 1.609344
BANDS = [(5, 20), (20, 40), (40, 60), (60, 90)]  # miles from the radar
EACH = {"choose": 10, "count": 15}
SEED = 20261225


def km(a, b, c, d):
    a, b, c, d = (np.radians(np.asarray(x, float)) for x in (a, b, c, d))
    return 12742.02 * np.arcsin(np.sqrt(np.sin((c - a) / 2) ** 2 + np.cos(a) * np.cos(c) * np.sin((d - b) / 2) ** 2))


def nearest(lat, lon):
    d = km(AT[:, 0], AT[:, 1], lat, lon)
    return NAMES[int(d.argmin())], float(d.min() / MILE)


def band(miles):
    return next((i for i, (a, b) in enumerate(BANDS) if a <= miles < b), None)


def get(url, tries=4):
    for k in range(tries):
        try:
            return urllib.request.urlopen(url, timeout=60).read().decode()
        except Exception as e:
            err = e
            time.sleep(2 + 3 * k)
    raise err


def is_open(a, b):
    return day_of(a) in OPEN and day_of(b) in OPEN


_warnings = {}


def warned(d, lat, lon, t):
    """Whether a Tornado Warning stood at this place at any time from 10 minutes before to 30 after."""
    from shapely.geometry import Point, shape

    if d not in _warnings:
        a = np.datetime64(d + "T12:00")
        r = json.loads(get(f"https://mesonet.agron.iastate.edu/geojson/sbw.geojson?sts={a}Z&ets={a + np.timedelta64(24, 'h')}Z"))
        s = lambda x: (np.datetime64(x.rstrip("Z")) - np.datetime64("1970-01-01T00:00")) / np.timedelta64(1, "s")
        _warnings[d] = [(s(f["properties"]["polygon_begin"]), s(f["properties"]["polygon_end"]), shape(f["geometry"])) for f in r["features"] if f["properties"]["phenomena"] == "TO" and f["properties"]["significance"] == "W"]
        time.sleep(0.5)
    return any(a <= t + 1800 and b >= t - 600 and g.contains(Point(lon, lat)) for a, b, g in _warnings[d])


def main(folder, tornadoes):
    rng = np.random.default_rng(SEED)
    # Every open day is in one part, for good.
    part = {d: ("choose" if x < 0.4 else "count") for d, x in zip(sorted(OPEN), rng.random(len(OPEN)))}
    out = []
    T = json.load(open(tornadoes))
    pool = []
    for x in T:
        lat, lon = place(x, (x["t0"] + x["t1"]) / 2)
        r, miles = nearest(lat, lon)
        if x["t1"] - x["t0"] >= 480 and band(miles) is not None and is_open(x["t0"] - 1800, x["t1"] + 1200):
            pool.append(dict(kind="tornado", part=part[x["day"]], band=band(miles), radar=r, miles=round(miles, 1), day=x["day"], a=x["t0"] - 1200, b=min(x["t1"] + 600, x["t0"] + 3600), tornado=x))
    print("tornadoes to draw from", collections.Counter((p["part"], p["band"]) for p in pool))
    per_day = collections.Counter()
    for p in ("choose", "count"):
        for b in range(4):
            these = [x for x in pool if x["part"] == p and x["band"] == b]
            n = 0
            for i in rng.permutation(len(these)):
                x = these[i]
                if n < EACH[p] and per_day[x["day"], b] < 2 and per_day[x["day"]] < 5:
                    per_day[x["day"], b] += 1
                    per_day[x["day"]] += 1
                    out.append(x)
                    n += 1

    # Rotating storms without a tornado: half on the days of these tornadoes, half on other days.
    se = storm_events(folder, [2020, 2021, 2022])
    se = se[[day_of(t) in OPEN for t in se.t0]]
    s = se[["t0", "t1", "BEGIN_LAT", "BEGIN_LON", "END_LAT", "END_LON"]].to_numpy(float)
    same = sorted({x["day"] for x in out})
    other = [d for d in sorted(OPEN) if d not in same]
    other = [other[i] for i in rng.permutation(len(other))[:110]]

    def listed(d):
        a = np.datetime64(d + "T12:00")
        f = lambda x: str(x).replace("-", "").replace("T", "").replace(":", "")[:12]
        t = get(f"https://www.ncei.noaa.gov/swdiws/csv/nx3mda/{f(a)}:{f(a + np.timedelta64(24, 'h'))}")
        rows = []
        for x in csv.DictReader(io.StringIO("\n".join(l for l in t.splitlines() if "," in l))):
            try:
                rank = int(x["STR_RANK"].rstrip("LSO "))
                rows.append((int(np.datetime64(x["ZTIME"].rstrip("Z")).astype("datetime64[s]").astype(int)), x["WSR_ID"], rank, float(x["LAT"]), float(x["LON"])))
            except (ValueError, KeyError, AttributeError, TypeError):
                continue
        return d, [r for r in rows if r[2] >= 5]

    with cf.ThreadPoolExecutor(4) as ex:
        lists = dict(ex.map(listed, same + other))
    print("days asked for", len(lists), "with rotation of rank 5 or more", sum(bool(v) for v in lists.values()))
    taken = []

    def clear(t, lat, lon):
        x = s[(s[:, 0] <= t + 5400) & (s[:, 1] >= t - 3600)]
        return not len(x) or min(km(x[:, 2], x[:, 3], lat, lon).min(), km(x[:, 4], x[:, 5], lat, lon).min(), km((x[:, 2] + x[:, 4]) / 2, (x[:, 3] + x[:, 5]) / 2, lat, lon).min()) > 40

    for group, days in (("same day", same), ("other day", other)):
        flat = [(d, *r) for d in days for r in lists[d]]
        order = iter(rng.permutation(len(flat)))
        want = {(p, b, w): (EACH[p] // 2 + (group == "same day" and EACH[p] % 2)) // 2 + (w and (EACH[p] // 2 + (group == "same day" and EACH[p] % 2)) % 2) for p in EACH for b in range(4) for w in (True, False)}
        asked, spare = 0, []
        for i in order:
            if not any(want.values()) or asked > 20000:
                break
            d, t, site, rank, lat, lon = flat[i]
            r, miles = nearest(lat, lon)
            b, p = band(miles), part[d]
            if b is None or site[1:] != r or not is_open(t - 1800, t + 3000) or not (want[p, b, True] or want[p, b, False]):
                continue
            if any(abs(t - q[0]) < 7200 and km(lat, lon, q[1], q[2]) < 100 for q in taken) or not clear(t, lat, lon):
                continue
            asked += 1
            w = warned(d, lat, lon, t)
            if not want[p, b, w]:
                if len(spare) < 2000:
                    spare.append((t, lat, lon, rank, r, miles, b, p, d, w))
                continue
            want[p, b, w] -= 1
            taken.append((t, lat, lon))
            out.append(dict(kind="no tornado", part=p, band=b, radar=r, miles=round(miles, 1), day=d, a=t - 1200, b=t + 2100, seen=dict(t=t, lat=lat, lon=lon, rank=rank), warned=bool(w), group=group))
        # Too few inside a warning at a distance: the rest is filled up without one.
        for t, lat, lon, rank, r, miles, b, p, d, w in spare:
            if want[p, b, not w] and not any(abs(t - q[0]) < 7200 and km(lat, lon, q[1], q[2]) < 100 for q in taken):
                want[p, b, not w] -= 1
                taken.append((t, lat, lon))
                out.append(dict(kind="no tornado", part=p, band=b, radar=r, miles=round(miles, 1), day=d, a=t - 1200, b=t + 2100, seen=dict(t=t, lat=lat, lon=lon, rank=rank), warned=bool(w), group=group))
        print(group, "asked", asked, "still wanted", {k: v for k, v in want.items() if v})
    for i, x in enumerate(out):
        x["case"] = i
    json.dump(out, open(f"{HERE}/cases.json", "w"), separators=(",", ":"))
    print(collections.Counter((x["kind"], x["part"], x["band"]) for x in out))
    print(collections.Counter((x["part"], x.get("group"), x.get("warned")) for x in out), "days", len({x["day"] for x in out}))


if __name__ == "__main__":
    main(*sys.argv[1:])
