"""
The words chosen on set A, read once on set B: python check.py <folder> <A|B>      What is claimed: RULES.md, last part.
"""
import json
import sys

import numpy as np
import pandas as pd

import count as C


def table(w, sets):
    """The soonest lines, with what was over the place and within 10 km around the time told."""
    r, a = C.load(w, sets)
    r = r[r.k == 0].reset_index(drop=True)
    x = {m["day"]: m["t"] for m in json.load(open(f"{w}/drawn.json"))["moments"]}
    out = []
    for day, q in r.groupby("day"):
        z = np.load(f"{w}/came/{day}.npz")
        t = np.arange(46) * 2 + (int(z["base"]) - x[day]) / 60
        near = abs(t[:, None] - q.told.to_numpy()) <= 10
        s3, s10 = z["s3"][:, q.p].astype(int), z["s10"][:, q.p].astype(int)
        hour = (t <= 60)[:, None]
        out.append(q.assign(**{f"on{v}": ((s3 >= v) & near).any(0) for v in (20, 35, 40, 45, 50)}, **{f"by{v}": ((s10 >= v) & near).any(0) for v in (35, 45, 50)}, hour20=((s3 >= 20) & hour).any(0), hour35=((s3 >= 35) & hour).any(0)))
    return pd.concat(out, ignore_index=True), C.Drawn(a.day.unique())


def main(w, sets):
    r, D = table(w, sets)
    say = lambda what, want, q, yes: print(f"| {what} | {want} | {len(q)} | {D.share(q.day, yes)} |")
    print(f"Set {sets}, {len(r)} lines, {r.day.nunique()} moments\n\n| Claim | Has to be | Cases | Of 100 |\n|---|---|---|---|")
    print("| **\"Heavy rain here\" isn't justified:** over the place within 10 minutes of the time told | | | |")
    for lo, hi in ((0, 15), (16, 30), (31, 60)):
        q = r[r.told.between(lo, hi)]
        for v in (50, 45, 40):
            say(f"told {lo} to {hi} min: {v} dBZ", "under 50", q, q[f"on{v}"])
    print("| **\"Rain here\" is:** 20 dBZ over the place within 10 minutes of the time told | | | |")
    for lo, hi, want in ((0, 15, "75 or more"), (16, 45, "75 or more"), (46, 60, "50 or more")):
        q = r[r.told.between(lo, hi)]
        say(f"told {lo} to {hi} min", want, q, q.on20)
    q = r[r.told <= 15]
    print("| **\"May be heavy\"** only up to 15 minutes and from 55 dBZ in the list: 40 dBZ over the place within 10 minutes | | | |")
    say("told 0 to 15 min, 55 dBZ and more", "50 or more", q[q.dbz >= 55], q[q.dbz >= 55].on40)
    say("the same, weaker storms (gets no \"may\")", "under 50", q[~(q.dbz >= 55)], q[~(q.dbz >= 55)].on40)
    print("| **\"Storm near you\"** up to 15 minutes: 35 dBZ within 10 km, within 10 minutes of the time told | | | |")
    say("told 0 to 15 min", "75 or more", q, q.by35)
    print("| **The minutes,** where moderate rain came within 30 minutes of the time told and wasn't there yet | | | |")
    for lo, hi, off in ((1, 15, 10), (16, 30, 20), (31, 60, 25)):
        q = r[r.told.between(lo, hi) & ~r["here 35"]]
        o = q["at 35"] - q.told
        q, o = q[o.abs() <= 30], o[o.abs() <= 30].abs()
        say(f"told {lo} to {hi} min: at most {off} off", "75 or more", q, o <= off)
        if off > 10:
            say(f"told {lo} to {hi} min: at most 10 off (so \"about\" isn't enough)", "under 75", q, o <= 10)
    print("| **\"Within the hour\"** from 16 minutes on: over the place by 60 minutes | | | |")
    q = r[r.told > 15]
    say("rain, 20 dBZ", "75 or more", q, q.hour20)
    say("moderate, 35 dBZ", "shown", q, q.hour35)


if __name__ == "__main__":
    main(*sys.argv[1:])
