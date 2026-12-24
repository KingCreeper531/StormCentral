"""
The first gate: for how many tornadoes was there another look? Only file lists are read, no scan.

  python count.py <work folder>            → <work>/count.json; the table is made by `count.py <work folder> show [<missed_rows.json>]`

A low scan of a radar is a file of its lowest tilt's velocity (N0G, before 2022 N0U; TV0 for an airport radar): one for every lowest
scan, also the extra ones between volumes. NAG/NAU only comes once a volume, after its second tilt.
"""
import datetime as dt
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", "tornado-look", "v2"), os.path.join(HERE, "..", "tornado-look")]
import objects as O  # noqa: E402
import radar  # noqa: E402
from storms import RADARS  # noqa: E402
from truth import km  # noqa: E402

UTC = dt.timezone.utc
AIR = json.load(open(f"{HERE}/airport-radars.json"))
CALC_S = 40


def words(f):
    return set(open(os.path.join(HERE, "..", f)).read().split())


def open_days():
    return words("tornado-proof/free-days.txt") - words("tornado-proof/compare-days.txt") - words("tornado-ai/closed-days.txt")


class Lists:
    """(site, kind, UTC day) → sorted starts and uploads, looked up once."""

    KINDS = {"low": ("N0G", "N0U"), "second": ("NAG", "NAU"), "air": ("TV0",)}

    def __init__(self):
        self.c = {}

    def get(self, k):
        s, kind, d = k
        got = {}
        for c in self.KINDS[kind]:
            got = {**{t: u for t, (_, u) in radar.level3_files(s, c, dt.date.fromisoformat(d)).items()}, **got}
            if len(got) > 100:
                break
        return np.array(sorted(got.items()), float).reshape(-1, 2)

    def fill(self, keys):
        keys = sorted(set(keys) - set(self.c))
        with ThreadPoolExecutor(32) as ex:
            self.c.update(zip(keys, ex.map(self.get, keys)))

    def at(self, s, kind, a, b):
        x = np.concatenate([self.c[(s, kind, d)] for d in both(a, b)])
        return x[(x[:, 0] >= a) & (x[:, 0] <= b)]


def both(a, b):
    return sorted({str(dt.datetime.fromtimestamp(t, UTC).date()) for t in (a, b)})


def main(work):
    days = open_days()
    tor = [q for q in O.tornadoes(work) if q["day"] in days]
    S, A = sorted(RADARS), sorted(AIR)
    sla, slo = np.array([RADARS[s] for s in S]).T
    ala, alo = np.array([AIR[s][:2] for s in A]).T
    L, keys = Lists(), []
    for q in tor:
        d, e = km(sla, slo, q["lat"], q["lon"]), km(ala, alo, q["lat"], q["lon"])
        q["r"] = [(S[i], float(d[i])) for i in np.argsort(d)[:5] if d[i] <= 200]
        q["a"] = [(A[i], float(e[i])) for i in np.argsort(e)[:3] if e[i] <= 90]
        span = both(q["t0"] - 5400, q["t0"])
        keys += [(s, "low", x) for s, _ in q["r"] for x in span] + [(s, "second", x) for s, _ in q["r"][:2] for x in span] + [(s, "air", x) for s, _ in q["a"] for x in span]
    L.fill(keys)
    out = []
    for q in tor:
        t = q["t0"]
        works = [(s, d, L.at(s, "low", t - 1800, t)) for s, d in q["r"]]
        works = [w for w in works if len(w[2])]
        air = [(s, d, L.at(s, "air", t - 1800, t)) for s, d in q["a"]]
        r = {"id": q["id"], "day": q["day"], "t0": t, "ef": q["ef"], "km": q["r"][0][1] if q["r"] else 999, "radars": [(s, d, len(x)) for s, d, x in works], "air": [(s, d, len(x)) for s, d, x in air if len(x)]}
        if works:
            s = works[0][0]
            low = L.at(s, "low", t - 5400, t)
            sec = L.at(s, "second", t - 5400, t) if (s, "second", both(t - 5400, t)[0]) in L.c else np.zeros((0, 2))
            up = dict(low)
            # A volume's look: both velocity files there (at least 90 s after its start), then the calculation.
            vol = np.array([(a, max(b, up.get(a, b), a + 90) + CALC_S) for a, b in sec if b - a < 1800]).reshape(-1, 2)
            one = np.array([(a, max(b, a + 45) + CALC_S) for a, b in low if b - a < 1800]).reshape(-1, 2)
            for name, x in (("volume", vol), ("scan", one)):
                r[name] = [min([m - a for a, b in x if b <= m], default=None) for m in np.arange(t - 1800, t + 1, 120)]
        out.append(r)
    json.dump(out, open(f"{work}/count.json", "w"))
    print(len(out), "tornadoes,", len(L.c), "lists")


if __name__ == "__main__":
    main(sys.argv[1])
