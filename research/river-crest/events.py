"""Crests of every gauge in the open years, and which gauges are used (PLAN.md). Into gauges.csv (in the repository) and $RC/events-open.json."""
import csv, json, os
import numpy as np
from crest import crests

RC = os.environ["RC"]
START, END = 333120, 368184
BASE = START - 200
SIZES = [50, 100, 250, 500, 1000, 2000]


def size(km2):
    return next(i for i, s in enumerate(SIZES) if km2 <= s)


def high_floor(level, years):
    """The level reached by 3 separate crests a year on average."""
    peaks = sorted((level[i] for i, _ in crests(level, np.nanmedian(level))), reverse=True)
    n = max(1, round(3 * years))
    return peaks[min(n, len(peaks)) - 1] if peaks else np.inf


def main():
    st = json.load(open(f"{RC}/stages.json"))
    why = {"few levels": 0, "above flood stage too long": 0, "ready": 0}
    ready = []
    for s, v in st.items():
        if not (v and v["minor"] and v["minor"] > 0 and v["unit"] == "ft"):
            continue
        level = np.load(f"{RC}/open/{s}.npy")
        own = level[200:]
        ok = ~np.isnan(own)
        if ok.mean() < 0.75:
            why["few levels"] += 1
            continue
        if (own[ok] >= v["minor"]).mean() > 0.05:
            why["above flood stage too long"] += 1
            continue
        why["ready"] += 1
        ready.append((s, size(v["km2"]), ok.sum() / 8766))
    print(why, "by size:", np.bincount([r[1] for r in ready], minlength=6))
    rng = np.random.default_rng(20261225)
    if len(ready) > 700:
        by = [[r for r in ready if r[1] == c] for c in range(6)]
        by = [[b[i] for i in rng.permutation(len(b))] for b in by]
        take = [0] * 6
        while sum(take) < 700:
            for c in range(6):
                if take[c] < len(by[c]) and sum(take) < 700:
                    take[c] += 1
        ready = [r for c in range(6) for r in by[c][: take[c]]]
    print("drawn:", len(ready), np.bincount([r[1] for r in ready], minlength=6))
    ev, rows = {}, []
    for s, c, years in sorted(ready):
        level = np.load(f"{RC}/open/{s}.npy")
        v = st[s]
        floor = float(min(high_floor(level, years), v["minor"]))
        got = [(i, b) for i, b in crests(level, floor) if i >= 200 and i + 72 < len(level)]
        ev[s] = [[i + BASE, b + BASE, round(float(level[i]), 2), bool(level[i] >= v["minor"]), round(float(level[b]), 2)] for i, b in got]
        rows.append([s, v["lid"], v["name"], v["lat"], v["lon"], v["huc"], round(v["km2"], 1), v["minor"], round(floor, 2), len(got), sum(e[3] for e in ev[s])])
    json.dump(ev, open(f"{RC}/events-open.json", "w"))
    with open("gauges.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow("usgs,nws,name,lat,lon,huc2,km2,flood_stage_ft,high_water_ft,high_waters_2018_2021,floods_2018_2021".split(","))
        w.writerows(rows)
    print(sum(len(e) for e in ev.values()), "high waters,", sum(r[-1] for r in rows), "floods")


if __name__ == "__main__":
    main()
