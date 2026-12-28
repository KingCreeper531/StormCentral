#!/usr/bin/env python3
"""For a day with tornado or severe thunderstorm warnings. In about a minute, with nothing to install or prepare:

    python3 research/server-list/storm_day.py

Compares what our server's list of storm-based warnings says of a place (outline, up to 5 m from its line counts as
inside) with what the weather service itself answers for that place. Places: inside each outline, on its line, and 60,
200 and 600 m to both sides of it. A place where they differ is asked for again, with a fresh list: warnings change
within the minute it takes. Asks only, about 400 small questions. Ends with 0 when nothing differs, else 1 (a
place on a line that the service counts out isn't one: our rule counts it in).

--any      every alert with an outline (floods and so on), from the weather service's own list: a trial on a calm day
--most N   places to ask for (400)
--server   where our server is
"""
import argparse, collections, gzip, json, math, random, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

EVENTS = ["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning", "Extreme Wind Warning", "Snow Squall Warning"]
NWS = "https://api.weather.gov/alerts/active?status=actual&message_type=alert,update"
ON_LINE_M = 5

a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
a.add_argument("--any", action="store_true")
a.add_argument("--most", type=int, default=400)
a.add_argument("--server", default="https://app.stormcentralwx.com")
o = a.parse_args()


def get(url, timeout=20):
    """(status, answer, seconds); status 0 when nobody answered."""
    began = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "live-check", "Accept-Encoding": "gzip"}), timeout=timeout) as r:
            body = r.read()
            return 200, json.loads(gzip.decompress(body) if r.headers.get("Content-Encoding") == "gzip" else body), time.time() - began
    except urllib.error.HTTPError as e:
        return e.code, None, time.time() - began
    except Exception:
        return 0, None, time.time() - began


def country():
    """{id: {event, geometry, sent}} of the list that is compared, and when it was last changed."""
    if o.any:
        code, d, _ = get(NWS, 40)
        if code != 200:
            sys.exit(f"The weather service gave no list ({code}).")
        return {f["properties"]["id"]: {**{k: f["properties"][k] for k in ("event", "sent")}, "geometry": f["geometry"]} for f in d["features"] if f["geometry"]}, d.get("updated")
    code, d, _ = get(o.server + "/api/alerts?scope=national", 40)
    if code != 200:
        sys.exit(f"Our server gave no list ({code}).")
    if d.get("old") or d.get("from"):
        sys.exit("Our server's list is an old one or the archive's: the page wouldn't use it early. Try again in a minute.")
    return {x["id"]: x for x in d["alerts"]}, d.get("listChanged")


polygons = lambda g: [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]


def in_ring(x, y, ring):
    c, j = False, len(ring) - 1
    for i in range(len(ring)):
        (xi, yi), (xj, yj) = ring[i][:2], ring[j][:2]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


def metres(x, y, ring):
    k, best = math.cos(math.radians(y)), 9e9
    for (x1, y1), (x2, y2) in zip((p[:2] for p in ring), (p[:2] for p in ring[1:])):
        X, Y, px, py = (x2 - x1) * k, y2 - y1, (x - x1) * k, y - y1
        L = X * X + Y * Y
        t = max(0, min(1, (px * X + py * Y) / L)) if L else 0
        best = min(best, math.hypot(px - t * X, py - t * Y) * 111_195)
    return best


def holds(g, x, y):
    return any((in_ring(x, y, p[0]) and not any(in_ring(x, y, h) for h in p[1:])) or min(metres(x, y, r) for r in p) <= ON_LINE_M for p in polygons(g))


def places(alerts):
    """Tornado warnings first, the same number of places for each."""
    rank = lambda x: EVENTS.index(x["event"]) if x["event"] in EVENTS else len(EVENTS)
    of = []
    for x in sorted(alerts.values(), key=rank):
        ring, mine = polygons(x["geometry"])[0][0], []
        lon, lat = (sum(p[i] for p in ring[1:]) / (len(ring) - 1) for i in (0, 1))
        mine.append(("middle", lat, lon))
        corner = random.choice(ring)
        mine.append(("corner", corner[1], corner[0]))
        for m in (60, 200, 600) * 3:
            i = random.randrange(len(ring) - 1)
            (x1, y1), (x2, y2) = ring[i][:2], ring[i + 1][:2]
            t, k = random.random(), math.cos(math.radians(y1))
            dx, dy = (x2 - x1) * k, y2 - y1
            n = math.hypot(dx, dy) or 1
            for s in (1, -1):
                mine.append((f"{m} m", y1 + (y2 - y1) * t + s * dx / n * m / 111_195, x1 + (x2 - x1) * t - s * dy / n * m / 111_195 / k))
        of.append(list({(round(la, 3), round(lo, 3)): (kind, round(la, 3), round(lo, 3)) for kind, la, lo in mine}.values()))
    turns = [p[i] for i in range(20) for p in of if i < len(p)]
    return turns[: o.most]


def ask(place):
    kind, lat, lon = place
    for _ in range(3):
        code, d, sec = get(f"{NWS}&point={lat:.3f},{lon:.3f}")
        if code in (200, 400):
            break
        time.sleep(1.5)
    return place, code, d and {f["properties"]["id"]: f["properties"] for f in d["features"] if (f["geometry"] if o.any else f["properties"]["event"] in EVENTS)}, sec


def differs(alerts, place, theirs):
    mine = {i for i, x in alerts.items() if holds(x["geometry"], place[2], place[1])}
    return [("missing", theirs[i]["event"], theirs[i]["sent"]) for i in theirs.keys() - mine] + [("extra", alerts[i]["event"], alerts[i]["sent"]) for i in mine - theirs.keys()]


began = time.time()
alerts, changed = country()
print(datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), "| list last changed", changed, "|", dict(collections.Counter(x["event"] for x in alerts.values())) or "nothing in effect")
if not o.any and not any(x["event"] in EVENTS[:2] for x in alerts.values()):
    print("No tornado or severe thunderstorm warning now: not the day for it.")
if not alerts:
    sys.exit(0)
random.seed(began)
with ThreadPoolExecutor(8) as pool:
    answers = list(pool.map(ask, places(alerts)))
    got = [r for r in answers if r[1] == 200]
    first = [r[0] for r in got if differs(alerts, r[0], r[2])]
    still = []
    if first:
        # Longer than the 25 s our server takes to ask anew.
        time.sleep(0 if o.any else 27)
        again, _ = country()
        still = [(r[0], differs(again, r[0], r[2])) if r[1] == 200 else (r[0], [("no answer", "", "")]) for r in pool.map(ask, first)]
        still = [s for s in still if s[1]]
hit = collections.Counter(p["event"] for r in got for p in r[2].values())
sec = sorted(r[3] for r in got) or [0]
print(f"{len(answers)} places, {len(got)} answered, {len(first)} differed at first, {len(still)} still after a fresh list")
print("warnings the service gave for them:", dict(hit))
print(f"the service took {sec[len(sec) // 2]:.2f} s in the middle, {sec[int(0.95 * len(sec))]:.2f} s for one in twenty, {sec[-1]:.2f} s at most")
bad = 0
for (kind, lat, lon), what in still:
    line = min((metres(lon, lat, r) for x in alerts.values() for p in polygons(x["geometry"]) for r in p), default=0)
    print(f"  {lat},{lon} ({kind}, {line:.1f} m from the nearest line):", "; ".join(" ".join(w) for w in what), "" if (by_rule := line <= ON_LINE_M and all(w[0] == "extra" for w in what)) else "<-- LOOK AT THIS")
    bad += not by_rule
print("Nothing differs, but for places on a line, which our rule counts in." if not bad else f"{bad} DIFFER.")
print(f"took {time.time() - began:.0f} s")
sys.exit(1 if bad else 0)
