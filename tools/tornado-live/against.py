"""
The marks of a run against the whole-day version's, one by one, and how long after the scan's end they came.

  python against.py <the run's folder> <day> <rows of ../tornado-ai/both-places/marks.py, csv> <out.csv>

The whole-day version's marks come from its rows by the judge's rule. A pair: the same level, the other's place at that moment within 10 km,
at most 30 minutes apart (two marks for one storm can't both hold). For a mark without a partner: the highest chance the other one had there.
"""
import glob
import json
import math
import sys

import numpy as np
import pandas as pd

import made
import marks

J, KM = made.J, made.J.KM
LEVELS = {"strong": 0.25, "weaker": 0.189}


def far(a, t, lat, lon):
    d = t - a["t"]
    y, x = (lat - a["lat"]) * KM - a["north"] * d / 1000, (lon - a["lon"]) * KM * math.cos(math.radians(a["lat"])) - a["east"] * d / 1000
    return np.hypot(x, y)


def pairs(a, b):
    """Closest in time first, each once."""
    c = []
    for i, p in a.iterrows():
        for j, q in b.iterrows():
            if abs(p.t - q.t) <= J.HOLDS and far(p, q.t, q.lat, q.lon) <= J.NEAR_KM:
                c.append((abs(p.t - q.t), i, j))
    out, ia, ib = [], set(), set()
    for _, i, j in sorted(c):
        if i not in ia and j not in ib:
            out.append((i, j))
            ia.add(i)
            ib.add(j)
    return out, [i for i in a.index if i not in ia], [j for j in b.index if j not in ib]


def main():
    folder, day, rows, out = sys.argv[1:]
    run, = glob.glob(f"{folder}/marks/*/{day}.jsonl")
    book = [{"t": q["ended"], "score": s["second"], **{k: s[k] for k in ("lat", "lon", "east", "north")}} for q in marks.read(marks.Folder(folder))[0] for s in q["storms"]]
    book = J.at_tornado(pd.DataFrame(book))
    a = pd.DataFrame([json.loads(l) for l in open(run)]).rename(columns={"made": "t", "chance": "score"})
    w = pd.read_csv(rows, dtype={"id": str, "day": str})
    begin = J.prepare.run.begins(day)
    lines = []
    for level, least in LEVELS.items():
        q = J.table(w)
        b = pd.DataFrame({k: v for k, v in zip(("t", "lat", "lon", "east", "north", "score"), q[:6])}).iloc[J.marks(q, least)].reset_index(drop=True)
        inside = lambda x: x[(x.t >= begin) & (x.t < begin + 86400)].reset_index(drop=True)
        b, p = inside(b), inside(a[a.level == level])
        both, only_a, only_b = pairs(p, b)
        dt_ = np.array([p.t[i] - b.t[j] for i, j in both])
        print(f"{level}: the run {len(p)}, the whole-day version {len(b)}; pairs {len(both)}, of them within 5 s {int((abs(dt_) <= 5).sum())}, within 3 minutes {int((abs(dt_) <= 180).sum())}; the run later by minutes (middle, 10th, 90th): {np.percentile(dt_, [50, 10, 90]).round(1) / 60 if len(dt_) else None}")
        for i, j in both:
            if abs(p.t[i] - b.t[j]) > 5:
                lines.append({"level": level, "what": "other moment", "utc": p.utc[i], "lat": p.lat[i], "lon": p.lon[i], "chance": p.score[i], "other_chance": round(b.score[j], 5), "minutes": round((p.t[i] - b.t[j]) / 60, 1)})
        for name, k, own, other in (("only the run", only_a, p, w), ("only the whole-day version", only_b, b, book)):
            for i in k:
                r = own.loc[i]
                l = {"level": level, "what": name, "utc": str(pd.Timestamp(r.t, unit="s"))[:19], "lat": r.lat, "lon": r.lon, "chance": round(r.score, 5)}
                n = other[abs(other.t - r.t) <= 300]
                d = np.hypot((n.lat - r.lat) * KM, (n.lon - r.lon) * KM * math.cos(math.radians(r.lat)))
                l["other_chance"] = round(n.score[d <= J.NEAR_KM].max(), 5) if (d <= J.NEAR_KM).any() else None
                l["why"] = "the other one's chance stayed under the level" if l["other_chance"] is not None and l["other_chance"] < least else "no storm there" if l["other_chance"] is None else "over the level there too, but another mark still held"
                lines.append(l)
    d = pd.DataFrame(lines, columns=["level", "what", "utc", "lat", "lon", "chance", "other_chance", "minutes", "why"])
    d.to_csv(out, index=False)
    print(d.fillna({"why": ""}).groupby(["level", "what", "why"]).size().to_string() if len(d) else "no difference")
    e = a.dropna(subset=["scan_end"]) if "scan_end" in a else a[:0]
    m = (e.t - e.scan_end) / 60
    print("minutes from the end of the newest scan behind a mark to the mark: middle, 10th, 90th, most", np.percentile(m, [50, 10, 90, 100]).round(1) if len(m) else None, "marks without one:", len(a) - len(e))


if __name__ == "__main__":
    main()
