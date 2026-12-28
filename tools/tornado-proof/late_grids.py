"""
Which steps of version 2 had a radar grid that came late or never (LIVE-PROOF.md, part 2). Reads names and upload times only, no weather.

  python late_grids.py <version-2 folder> <days.txt> <out.csv>

A step (every 4 minutes) is late if one of its six grids was uploaded more than 6 minutes after the step's time or never came.
`clean` is 1 if neither the step nor any in the 44 minutes before it was late: path 2 looks 40 minutes back.
`knew_too_early_s`: the frozen program works from the archive and knows at once that a grid never came. A live one learns it when the next grid of
that kind is there, or after 6 minutes. That many seconds the archive's rows of this step stand too early.
"""
import csv
import os
import sys
from concurrent.futures import ThreadPoolExecutor

WAIT_S, BACK_S = 360, 44 * 60


def steps(F, day):
    D, out, archive, live, bad = F.Day(day), [], 0, 0, -1e18
    for t, files in D.steps():
        gone = [f for f, x in files.items() if x is None or x[0] <= t - 61]  # the expected one never came; an older one has to do
        late = [f for f, x in files.items() if f not in gone and x[1] > t + WAIT_S]
        if gone or late:
            bad = t
        if files["ll"] is None or files["ref"] is None:
            out.append((day, int(t), 0, ""))
            continue
        there = max(x[1] for x in files.values() if x is not None)
        known = max([there, *(min([t + WAIT_S, *(x[1] for x in D.files[f] if x[0] > t + 59)]) for f in gone)])
        archive, live = max(archive, there), max(live, known, archive, there)
        out.append((day, int(t), int(t - bad > BACK_S), round(live - archive)))
    return out


if __name__ == "__main__":
    folder, listed, o = sys.argv[1:4]
    sys.path.insert(0, os.path.join(folder, "path-2", "tornado-early"))
    import fields

    with open(listed) as f, ThreadPoolExecutor(4) as ex:
        rows = [r for x in ex.map(lambda d: steps(fields, d), f.read().split()) for r in x]
    with open(o, "w", newline="") as f:
        csv.writer(f, lineterminator="\n").writerows([("day", "step", "clean", "knew_too_early_s"), *rows])
    print(f"{len(rows)} steps, {sum(r[2] for r in rows)} clean, {sum(bool(r[3]) for r in rows)} known too early")
