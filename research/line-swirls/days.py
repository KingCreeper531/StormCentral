"""
Splits the storm days of 2016 to 2025 into open and closed spells, before any radar picture is looked at.

  python days.py <folder with YEAR.csv.gz of Storm Events> <compare-days.txt> <looked-at-days.txt>

A day runs from 12 to 12 UTC. A storm day has a tornado or at least 10 reports of hail or thunderstorm wind. A spell is
storm days in a row; a run of more than 7 days is cut at its quietest day. Half of the spells of each half year (November to
April, May to October) of each year are closed. The 200 days kept for comparing tornado models are in neither half.
"""
import collections
import datetime as dt
import hashlib
import json
import os
import random
import sys

import pandas as pd

import truth

HERE = os.path.dirname(os.path.abspath(__file__))
SEED, LAST = 20261225, 7
D = dt.date.fromisoformat


def day_of(t):
    return str(dt.datetime.fromtimestamp(t - 12 * 3600, dt.timezone.utc).date())


def reports(f):
    d = pd.read_csv(f, dtype=str, usecols=["STATE", "EVENT_TYPE", "BEGIN_DATE_TIME", "CZ_TIMEZONE"])
    d = d[d.EVENT_TYPE.isin(["Tornado", "Hail", "Thunderstorm Wind"]) & ~d.STATE.isin(truth.OUTSIDE)]
    return [(day_of(truth._seconds(a, z)), e == "Tornado") for a, z, e in zip(d.BEGIN_DATE_TIME, d.CZ_TIMEZONE, d.EVENT_TYPE)]


def cut(run, n):
    if len(run) <= LAST:
        return [run]
    k = min(range(1, len(run) - 1), key=lambda i: (n[run[i]], abs(i - len(run) / 2)))
    return cut(run[:k], n) + cut(run[k:], n)


if __name__ == "__main__":
    folder, compare, looked = sys.argv[1:]
    n, tor = collections.Counter(), collections.Counter()
    for y in range(2016, 2026):
        for d, t in reports(f"{folder}/{y}.csv.gz"):
            n[d] += 1
            tor[d] += t
    aside = set(open(compare).read().split())
    days = sorted(d for d in n if (n[d] >= 10 or tor[d]) and "2016-01-01" <= d <= "2025-12-31" and d not in aside)
    runs = []
    for d in days:
        if runs and D(d) - D(runs[-1][-1]) == dt.timedelta(1):
            runs[-1].append(d)
        else:
            runs.append([d])
    spells = [s for r in runs for s in cut(r, n)]
    by = {}
    for s in spells:
        q = D(s[0])
        by.setdefault((q.year, 5 <= q.month <= 10), []).append(s)
    rnd, closed, opened = random.Random(SEED), [], []
    for k in sorted(by):
        g = sorted(by[k])
        pick = set(rnd.sample(range(len(g)), round(len(g) / 2)))
        for i, s in enumerate(g):
            (closed if i in pick else opened).append(s)
    seen = {l.split()[0] for l in open(looked)}
    r = {"seed": SEED}
    for name, x in (("open", opened), ("closed", closed)):
        text = "".join(" ".join(s) + "\n" for s in sorted(x))
        open(f"{HERE}/{name}-spells.txt", "w").write(text)
        r[name] = dict(spells=len(x), days=sum(map(len, x)), days_another_test_here_used=sum(d in seen for s in x for d in s), sha256=hashlib.sha256(text.encode()).hexdigest())
    open(f"{HERE}/closed-days-used-elsewhere.txt", "w").write("".join(d + "\n" for s in sorted(closed) for d in s if d in seen))
    json.dump(r, open(f"{HERE}/days.json", "w"), indent=1)
    print(json.dumps(r, indent=1))
