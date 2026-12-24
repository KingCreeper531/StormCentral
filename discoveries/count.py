"""Counts again, for tomorrow and the day after, what a rain chance of 30% meant and how far highs and lows were off.

Needs given/, app/, stations.csv of this branch and measured.csv beside this file: python3 count.py [folder with given and app]
Only days on which the source's hours and a measurement are there. Ranges: 95% by drawing the issue times again 10,000 times.
"""
import csv, datetime, glob, gzip, json, os, random, sys
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(HERE)
stations = list(csv.DictReader(open(f"{ROOT}/stations.csv")))
measured = {(int(r["row"]), r["day"]): r for r in csv.DictReader(open(f"{HERE}/measured.csv"))}
num = lambda x: None if x in ("", None) else float(x)
F = lambda c: c * 1.8 + 32
random.seed(1)


def ratio(parts):
    """sum / count, with its 95% range; `parts`: (sum, count) by issue time."""
    draws = []
    for _ in range(10000):
        pick = random.choices(parts, k=len(parts))
        n = sum(c for _, c in pick)
        if n: draws.append(sum(s for s, _ in pick) / n)
    draws.sort()
    return sum(s for s, _ in parts) / sum(c for _, c in parts), draws[250], draws[9749], sum(c for _, c in parts)


files = sorted(glob.glob(f"{ROOT}/given/*.json.gz"))
print(len(files), "issue times,", os.path.basename(files[0])[:10], "to", os.path.basename(files[-1])[:10])
for ahead, name in ((1, "tomorrow"), (2, "the day after")):
    rain = {k: [] for k in ("wettest hour, midnight to 11 PM", "wettest hour, 1 AM to midnight", "all hours (the app)")}
    miss = {(a, b): [] for a in ("high", "low") for b in ("best match", "Blend alone", "the app")}
    airports = set()
    for path in files:
        given, app = json.load(gzip.open(path)), json.load(gzip.open(path.replace("/given/", "/app/")))
        rows = {k: [0, 0] for k in rain}
        errors = {k: [0, 0] for k in miss}
        for i, (s, o) in enumerate(zip(given["s"], app)):
            if not s.get("mid"): continue
            a, b = s["mid"][ahead], s["mid"][ahead + 1]
            day = datetime.datetime.fromtimestamp(a, ZoneInfo(stations[i]["timezone"])).date().isoformat()
            m = measured.get((i, day))
            if not m: continue
            i0, i1 = (a - given["base"]) // 3600, (b - given["base"]) // 3600
            # A chance stands at the end of its hour, so a day's own are those from 1 AM to midnight. Open-Meteo's daily
            # figure, and apps that show it, take the ones from midnight to 11 PM: that is what the page counted.
            shown, hours = s["p"][i0:i1], s["p"][i0 + 1 : i1 + 1]
            wet = num(m["rain_in"])
            if wet is not None and hours and None not in hours and None not in shown and o["p"][ahead] is not None:
                airports.add(i)
                for k, p in (("wettest hour, midnight to 11 PM", max(shown)), ("wettest hour, 1 AM to midnight", max(hours)), ("all hours (the app)", o["p"][ahead])):
                    if 25 <= round(p) <= 34:
                        rows[k][0] += wet >= 0.01
                        rows[k][1] += 1
            for what, pick, col in (("high", max, "high_f"), ("low", min, "low_f")):
                t, n, got = s["t"][i0:i1], s["nt"][i0:i1], num(m[col])
                mine = o["hi" if what == "high" else "lo"][ahead]
                if got is None or mine is None or None in t or None in n: continue
                for k, v in (("best match", pick(t)), ("Blend alone", pick(n)), ("the app", mine)):
                    errors[what, k][0] += abs(F(v) - got)
                    errors[what, k][1] += 1
        for k in rain: rain[k].append(tuple(rows[k]))
        for k in miss: miss[k].append(tuple(errors[k]))
    print(f"\n{name}, {len(airports)} airports")
    for k, parts in rain.items():
        v, lo, hi, n = ratio(parts)
        print(f"  30% (25 to 34) by {k}: it rained in {100*v:.1f} of 100 ({100*lo:.0f} to {100*hi:.0f}), {n} times")
    for (what, k), parts in miss.items():
        v, lo, hi, n = ratio(parts)
        print(f"  {what:4} {k:11} off by {v:.2f} F ({lo:.2f} to {hi:.2f}), n {n}")
    for what in ("high", "low"):
        for k in ("best match", "Blend alone"):
            v, lo, hi, _ = ratio([(x[0] - y[0], x[1]) for x, y in zip(miss[what, k], miss[what, "the app"])])
            print(f"  {what:4} the app closer than {k} by {v:.2f} F ({lo:.2f} to {hi:.2f})")
