"""
The whole record of a version, every miss included: one line for each mark and one for each tornado.

  python record.py <work> <days.txt> <said.parquet> <level> <out folder> [--listed]

<work> and <said> as for judge.py. Writes marks.csv and tornadoes.csv; the counts printed are those of judge.py.
"""
import csv
import os
import sys

import pandas as pd
import shapely

import gain
import judge as J
import prepare

utc = lambda t: pd.Timestamp(t, unit="s").strftime("%Y-%m-%d %H:%M")


def main(work, listed_days, said, level, out, listed=False):
    days, level = sorted(set(open(listed_days).read().split())), float(level)
    q = pd.read_parquet(said)
    q["day"] = q.day.astype(str)
    q = q[q.day.isin(set(days))].assign(id=lambda x: x.id.astype(str))
    b = q.day.map(prepare.run.begins)
    q = q[(q.t >= b - 2700) & (q.t <= b + 86400 + 1800)]
    by = dict(tuple((J.at_tornado(q) if listed else q).groupby("day")))
    tor, war = prepare.tornadoes(work), prepare.warnings(work)
    marks, tornadoes = [], []
    for d in days:
        b = prepare.run.begins(d)
        near = [x for x in tor if x["t1"] > b - 7200 and x["t0"] < b + 93600]
        shown = [w for w in war if w["t1"] > b - 7200 and w["t0"] < b + 93600]
        first = {}
        if d in by:
            t = J.table(by[d])
            points = J.path(near)
            for i in J.marks(t, level):
                r = [near[k] for k in J.right(t, i, points)]
                for x in r:
                    first[x["id"]] = min(first.get(x["id"], 1e18), t[0][i])
                if b <= t[0][i] < b + 86400:
                    here = any(w["t0"] <= t[0][i] < w["t1"] and shapely.contains_xy(w["area"], t[2][i], t[1][i]) for w in shown)
                    marks.append([d, utc(t[0][i]), f"{t[1][i]:.3f}", f"{t[2][i]:.3f}", f"{t[5][i]:.3f}", {"to come": "right, tornado still to come", "on ground": "right, tornado on the ground", "over": "right, tornado just over"}[gain.kind(t[0][i], r)] if r else "wrong", "yes" if here else "no", " ".join(str(x["id"]) for x in r)])
        for x in near:
            if x["day"] != d:
                continue
            w = [y["t0"] for y in shown if y["t0"] <= x["t0"] < y["t1"] and shapely.contains_xy(y["area"], x["lon"], x["lat"])]
            f = first.get(x["id"])
            tornadoes.append([d, utc(x["t0"]), f"{x['lat']:.3f}", f"{x['lon']:.3f}", "unknown" if x["ef"] < 0 else f"EF{x['ef']}", "missed" if f is None else "found", "" if f is None else f"{(x['t0'] - f) / 60:.0f}", f"{(x['t0'] - min(w)) / 60:.0f}" if w else "", x["id"]])
    os.makedirs(out, exist_ok=True)
    for name, head, rows in (
        ("marks.csv", ["day (12 to 12 UTC)", "begins (UTC)", "lat", "lon", "score", "what became of it", "tornado warning in effect there", "tornadoes (Storm Events)"], marks),
        ("tornadoes.csv", ["day (12 to 12 UTC)", "touchdown (UTC)", "lat", "lon", "strength", "marks", "first right mark, minutes before touchdown", "warning at touchdown, issued minutes before", "id (Storm Events)"], tornadoes),
    ):
        with open(f"{out}/{name}", "w", newline="", encoding="utf-8") as f:
            csv.writer(f).writerows([head, *rows])
    right, found = sum(r[5] != "wrong" for r in marks), sum(r[5] == "found" for r in tornadoes)
    print(f"{len(days)} days: {len(marks)} marks, {right} right, {len(marks) - right} wrong; {len(tornadoes)} tornadoes, {found} found, {len(tornadoes) - found} missed; {sum(r[7] != '' for r in tornadoes)} under a warning at touchdown")


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if x != "--listed"]
    main(*a[:5], "--listed" in sys.argv)
