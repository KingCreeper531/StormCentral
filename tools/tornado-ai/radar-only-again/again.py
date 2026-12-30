"""
The count of RADAR-ONLY.md once more, written anew by the builder from the written rules: own reading of Storm Events, own joining, own marks, own ranges.
Nothing is imported from the common judge. Distances are exact along the track (the judge takes one point a minute).

  python again.py keep <NOAA's yearly files…> <days.txt> <kept.csv>      keeps the tornadoes that begin on the days asked for; the rest is dropped unseen
  python again.py count <kept.csv> <days.txt> <folder with the four lists> [day left out …]
"""
import csv
import datetime as dt
import gzip
import math
import sys

import numpy as np
import pandas as pd

UTC, R = dt.timezone.utc, 6371.0088
KM = math.pi * R / 180
NOT = {"ALASKA", "HAWAII", "PUERTO RICO", "GUAM", "AMERICAN SAMOA", "VIRGIN ISLANDS", "GUAM WATERS", "HAWAII WATERS"}
COLUMNS = ["EVENT_ID", "BEGIN_DATE_TIME", "END_DATE_TIME", "CZ_TIMEZONE", "TOR_F_SCALE", "BEGIN_LAT", "BEGIN_LON", "END_LAT", "END_LON"]


def seconds(text, zone):
    k = len(zone)
    while k and (zone[k - 1].isdigit() or zone[k - 1] in "+-"):
        k -= 1
    local = dt.datetime.strptime(text, "%d-%b-%y %H:%M:%S").replace(tzinfo=UTC)
    return local.timestamp() - 3600 * int(zone[k:])


day_of = lambda s: str(dt.datetime.fromtimestamp(s - 43200, UTC).date())
begins = lambda d: dt.datetime.fromisoformat(d + "T12:00:00+00:00").timestamp()


def keep(files, days, to):
    n = 0
    with open(to, "w", newline="") as o:
        w = csv.writer(o)
        w.writerow(COLUMNS)
        for f in files:
            with gzip.open(f, "rt", encoding="utf-8", errors="replace", newline="") as i:
                for r in csv.DictReader(i):
                    if r["EVENT_TYPE"] == "Tornado" and r["STATE"] not in NOT and r["BEGIN_LAT"] and r["BEGIN_LON"] and day_of(seconds(r["BEGIN_DATE_TIME"], r["CZ_TIMEZONE"])) in days:
                        w.writerow([r[c] for c in COLUMNS])
                        n += 1
    print(n, "pieces kept")


def apart(a, b, c, d):
    p, q = math.radians(a), math.radians(c)
    return 2 * R * math.asin(min(1, math.sqrt(math.sin((q - p) / 2) ** 2 + math.cos(p) * math.cos(q) * math.sin(math.radians(d - b) / 2) ** 2)))


def tornadoes(path):
    piece = []
    for r in csv.DictReader(open(path)):
        a, b = seconds(r["BEGIN_DATE_TIME"], r["CZ_TIMEZONE"]), seconds(r["END_DATE_TIME"], r["CZ_TIMEZONE"])
        la, lo = float(r["BEGIN_LAT"]), float(r["BEGIN_LON"])
        end = (float(r["END_LAT"]), float(r["END_LON"])) if r["END_LAT"] and r["END_LON"] else (la, lo)
        ef = [int(c) for c in r["TOR_F_SCALE"] if c.isdigit()]
        piece.append(dict(a=a, b=max(a, b), at=(la, lo), to=end, ef=ef[0] if ef else -1))
    piece.sort(key=lambda p: (p["a"], p["b"], p["at"]))
    whole = []
    for p in piece:  # goes on where another one ended within 3 minutes and 3 km
        last = [w for w in whole if abs(p["a"] - w[-1]["b"]) <= 180 and apart(*p["at"], *w[-1]["to"]) <= 3]
        last[-1].append(p) if last else whole.append([p])
    return [dict(a=w[0]["a"], ef=max(p["ef"] for p in w), day=day_of(w[0]["a"]), pieces=w) for w in whole]


def touches(m, p):
    """Is this piece within 10 km of the moving mark at some moment from 5 minutes before to 30 minutes after it begins? Exact, both move evenly."""
    t, la, lo, east, north = m
    a, b = max(p["a"], t - 300), min(p["b"], t + 1800)
    if a > b:
        return False
    c, long = math.cos(math.radians(la)), p["b"] - p["a"]

    def off(s):
        f = (s - p["a"]) / long if long else 0
        return ((p["at"][1] + (p["to"][1] - p["at"][1]) * f - lo) * KM * c - east * (s - t) / 1000, (p["at"][0] + (p["to"][0] - p["at"][0]) * f - la) * KM - north * (s - t) / 1000)

    (x, y), (u, v) = off(a), off(b)
    dx, dy = u - x, v - y
    n = dx * dx + dy * dy
    f = min(1, max(0, -(x * dx + y * dy) / n)) if n else 0
    return math.hypot(x + f * dx, y + f * dy) <= 10


def day_marks(g, level):
    """Rows of one day in time (the surer first) → those on which a mark begins."""
    live, hidden, out = [], {}, []
    for r in g:
        s, t, la, lo, east, north, who = r
        if s < level or hidden.get(who, -1) >= t:
            continue
        live = [m for m in live if m[1] + 1800 >= t]
        c, till = math.cos(math.radians(la)), None
        for m in live:
            w = t - m[1]
            if math.hypot((lo - m[3]) * KM * c - m[4] * w / 1000, (la - m[2]) * KM - m[5] * w / 1000) <= 10:
                till = m[1] + 1800
                break
        if till is None:
            live.append(r)
            out.append(r)
            till = t + 1800
        hidden[who] = till
    return out


def begun(rows, days, level):
    return {d: [r for r in day_marks(rows[d], level) if begins(d) <= r[1] < begins(d) + 86400] for d in days}


def judged(q, days, by, goal, late=0):
    q = q[q.score >= -1.9]
    la = q.lat + q.north * late / 1000 / KM
    q = q.assign(t=q.t + late, lon=q.lon + q.east * late / 1000 / (KM * np.cos(np.radians(q.lat))), lat=la)
    b = q.day.map({d: begins(d) for d in days})
    q = q[(q.t >= b - 2700) & (q.t <= b + 88200)].sort_values(["t", "score", "id"], ascending=[True, False, True], kind="stable")
    rows = {d: [] for d in days} | {d: list(zip(*(g[c].tolist() for c in ("score", "t", "lat", "lon", "east", "north", "id")))) for d, g in q.groupby("day")}
    many = lambda h: sum(map(len, begun(rows, days, h).values()))
    v = np.unique(q.score.to_numpy())
    lo, hi = 0, len(v) - 1  # the lowest score that makes no more marks than asked for
    assert many(v[0]) > goal
    while hi - lo > 1:
        mid = (lo + hi) // 2
        lo, hi = (mid, hi) if many(v[mid]) > goal else (lo, mid)
    all_ = begun(rows, days, v[hi])
    out = np.zeros((len(days), 5))  # marks, right, to come, found, EF2 found
    for k, d in enumerate(days):
        hit = set()
        for r in day_marks(rows[d], v[hi]):
            m = r[1], *r[2:6]
            ok = [i for i in by[d] if any(touches(m, p) for p in TOR[i]["pieces"])]
            if begins(d) <= r[1] < begins(d) + 86400:
                out[k, :3] += 1, bool(ok), any(TOR[i]["a"] >= r[1] for i in ok)
            hit |= {i for i in ok if TOR[i]["day"] == d}
        out[k, 3:] = len(hit), sum(TOR[i]["ef"] >= 2 for i in hit)
    assert sum(map(len, all_.values())) == out[:, 0].sum()
    return float(v[hi]), out


def main(kept, listed, folder, *gone):
    global TOR
    days = [d for d in sorted(open(listed).read().split()) if d not in gone]
    TOR = [q for q in tornadoes(kept) if q["day"] in set(days)]
    by = {d: [i for i, q in enumerate(TOR) if begins(d) - 7200 < max(p["b"] for p in q["pieces"]) and q["a"] < begins(d) + 93600] for d in days}
    many = np.array([sum(q["day"] == d for q in TOR) for d in days])
    big = sorted(range(len(days)), key=lambda k: -many[k])[:3]
    print(len(days), "days,", len(TOR), "tornadoes,", sum(q["ef"] >= 2 for q in TOR), "EF2 and stronger; three biggest days", [int(many[k]) for k in big])
    # Blocks of 5 days, own draw
    block = np.unique([dt.date.fromisoformat(d).toordinal() // 5 for d in days], return_inverse=True)[1]
    r = np.random.default_rng(20261230)
    times = np.stack([np.bincount(r.integers(0, block.max() + 1, block.max() + 1), minlength=block.max() + 1)[block] for _ in range(10000)])
    rest = np.ones(len(days))
    rest[big] = 0
    goal, got = 2.7 * len(days), {}
    for late in (0, 150):
        for n in ("without", "with", "no-networks", "networks-only")[: 4 if not late else 2]:
            q = pd.read_parquet(f"{folder}/{n}.parquet")
            level, o = judged(q[q.day.isin(set(days))].assign(id=lambda z: z.id.astype(str)), days, by, goal, late)
            got[n, late] = o
            print(n, f"{late} s later" if late else "", f"level {level:.4f}: marks, right, to come, found, EF2 found", o.sum(0).astype(int).tolist(), flush=True)
    for a, b, late in (("with", "without", 0), ("with", "without", 150), ("no-networks", "without", 0), ("networks-only", "without", 0), ("with", "networks-only", 0)):
        d = got[a, late] - got[b, late]
        for c, name in ((1, "right"), (2, "to come")):
            z = np.percentile(times @ d[:, c], [0.15, 99.85])
            print(f"{a} less {b}{' late' if late else ''}, {name}: {d[:, c].sum():+.0f}, 99.7% {z[0]:+.0f} to {z[1]:+.0f}, without the three biggest days {(d[:, c] * rest).sum():+.0f}")
    d = (got["with", 0] - got["without", 0])[:, 1]
    print("by year", {y: int(sum(v for v, x in zip(d, days) if x[:4] == y)) for y in sorted({x[:4] for x in days})})


if __name__ == "__main__":
    if sys.argv[1] == "keep":
        keep(sys.argv[2:-2], set(open(sys.argv[-2]).read().split()), sys.argv[-1])
    else:
        main(*sys.argv[2:])
