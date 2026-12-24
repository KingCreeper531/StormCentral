"""
2013 to 2015, all of it closed: added before any closed day was opened, because the model wind that forced the start in 2016 is no
longer needed. The same rule for storm days and spells as days.py. A spell that touches an open spell is left out.

  python days_more.py <folder with YEAR.csv.gz of Storm Events> <compare-days.txt> <looked-at-days.txt>
"""
import collections
import datetime as dt
import sys

from days import HERE, D, cut, reports

if __name__ == "__main__":
    folder, compare, looked = sys.argv[1:]
    n, tor = collections.Counter(), collections.Counter()
    for y in range(2013, 2016):
        for d, t in reports(f"{folder}/{y}.csv.gz"):
            n[d] += 1
            tor[d] += t
    aside = set(open(compare).read().split())
    opened = set(open(f"{HERE}/open-spells.txt").read().split())
    days = sorted(d for d in n if (n[d] >= 10 or tor[d]) and "2013-01-01" <= d <= "2015-12-31" and d not in aside)
    runs = []
    for d in days:
        if runs and D(d) - D(runs[-1][-1]) == dt.timedelta(1):
            runs[-1].append(d)
        else:
            runs.append([d])
    spells = [s for r in runs for s in cut(r, n) if str(D(s[-1]) + dt.timedelta(1)) not in opened]
    open(f"{HERE}/closed-early-spells.txt", "w").write("".join(" ".join(s) + "\n" for s in spells))
    seen = {l.split()[0] for l in open(looked) if l.strip()}
    open(f"{HERE}/closed-early-days-used-elsewhere.txt", "w").write("".join(d + "\n" for s in spells for d in s if d in seen))
    print(len(spells), "spells", sum(map(len, spells)), "days;", sum(tor[d] for s in spells for d in s), "tornado reports; days another test here used", sum(d in seen for s in spells for d in s), "; set aside", sum(d.startswith(("2013", "2014", "2015")) for d in aside))
