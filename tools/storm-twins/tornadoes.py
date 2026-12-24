"""
Tornadoes of a list of days, and nothing of other days. The joining over county lines is truth.py of ../tornado-look.

  python tornadoes.py <folder with events/YEAR.csv.gz> <list of days> <out.pkl>
"""
import datetime as dt
import glob
import pickle
import sys

import truth


def day_of(t):
    return str(dt.datetime.fromtimestamp(t - 12 * 3600, dt.timezone.utc).date())


if __name__ == "__main__":
    folder, listed, out = sys.argv[1:]
    days = set(open(listed).read().split())
    years = sorted({d[:4] for d in days})
    tor = truth.tornadoes([f for y in years for f in glob.glob(f"{folder}/events/{y}.csv.gz")])
    for q in tor:
        q["day"] = day_of(q["t0"])
    tor = [q for q in tor if q["day"] in days]
    pickle.dump(tor, open(out, "wb"))
    n = {}
    for q in tor:
        n.setdefault(q["day"][:4], []).append(q["day"])
    for y in sorted(n):
        print(y, "tornadoes", len(n[y]), "days", len(set(n[y])))
