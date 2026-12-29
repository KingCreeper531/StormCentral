"""TODAY.md, before the count of 2026: are its reports there? The number of reports of truth_today.py's kinds (with a place) by month, March to August, 2021 to 2026. No forecast is read.
usage, in the data folder: months.py        writes results/months.txt; ends with an error if a month of 2026 has less than half of the lowest of the five years"""
import csv, datetime as dt, gzip, hashlib, io, os
from truth_today import KINDS, SUMS

n = {}
for y in range(2021, 2027):
    f = f"se/d{y}_c20261119.gz"
    assert hashlib.sha256(open(f, "rb").read()).hexdigest().startswith(SUMS[y]), f
    for r in csv.DictReader(io.TextIOWrapper(gzip.open(f), errors="replace")):
        k = KINDS.get(r["EVENT_TYPE"])
        if not k or not r["BEGIN_LAT"] or (k == "h" and float(r["MAGNITUDE"] or 0) < 1): continue
        m = int(r["BEGIN_YEARMONTH"][4:])
        n[y, m, k] = n.get((y, m, k), 0) + 1
out, bad = [], []
for m in range(3, 9):
    each = [tuple(n.get((y, m, k), 0) for k in "thw") for y in range(2021, 2027)]
    sums = [sum(e) for e in each]
    low = min(sums[:5])
    if sums[5] < low / 2: bad.append(m)
    out.append(f"{dt.date(2026, m, 1):%B}: 2026 {sums[5]} (tornado {each[5][0]}, hail {each[5][1]}, wind {each[5][2]}); 2021 to 2025 " + ", ".join(f"{s} ({'/'.join(map(str, e))})" for s, e in list(zip(sums, each))[:5]) + f"; {sums[5]/low:.2f} times the lowest")
out.append("STOP: " + ", ".join(map(str, bad)) if bad else "no month under half of the lowest: it goes on")
open(os.path.dirname(os.path.abspath(__file__)) + "/results/months.txt", "w").write("\n".join(out) + "\n")
print("\n".join(out))
if bad: raise SystemExit(1)
