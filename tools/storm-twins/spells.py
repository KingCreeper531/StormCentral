"""
Weather spells: storm days in a row. A storm day (12 to 12 UTC) has 10 or more reports of hail or thunderstorm wind in the 48
states. Tornado rows are dropped while reading, so nothing here knows of tornadoes. A run of more than 7 days is cut at its
quietest day, again and again, never within a day of its ends.

  python spells.py <folder with YEAR.csv.gz> <out.json>
"""
import collections
import datetime as dt
import glob
import json
import sys

import pandas as pd

import truth

MOST, LEAST = 7, 10


def cut(run, n):
    if len(run) <= MOST:
        return [run]
    k = min(range(2, len(run) - 2), key=lambda i: (n[run[i]], abs(i - len(run) / 2)))
    return cut(run[:k], n) + cut(run[k:], n)


def spells(folder):
    n = collections.Counter()
    for f in sorted(glob.glob(f"{folder}/*.csv.gz")):
        d = pd.read_csv(f, dtype=str, usecols=["EVENT_TYPE", "STATE", "BEGIN_DATE_TIME", "CZ_TIMEZONE"])
        d = d[d.EVENT_TYPE.isin(["Hail", "Thunderstorm Wind"]) & ~d.STATE.isin(truth.OUTSIDE)]
        for a, z in zip(d.BEGIN_DATE_TIME, d.CZ_TIMEZONE):
            n[str(dt.datetime.fromtimestamp(truth._seconds(a, z) - 43200, dt.timezone.utc).date())] += 1
    days = sorted(d for d in n if n[d] >= LEAST)
    runs = []
    for d in days:
        if runs and dt.date.fromisoformat(d) - dt.date.fromisoformat(runs[-1][-1]) == dt.timedelta(1):
            runs[-1].append(d)
        else:
            runs.append([d])
    return [p for r in runs for p in cut(r, n)]


if __name__ == "__main__":
    s = spells(sys.argv[1])
    json.dump(s, open(sys.argv[2], "w"))
    print(len(s), "spells,", sum(map(len, s)), "storm days; lengths", sorted(collections.Counter(map(len, s)).items()))
