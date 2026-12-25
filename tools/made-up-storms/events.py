"""
Storm Events with only the days this folder may know: the open days of path 1's tables and their neighbours.

  python events.py <work> <tables of tornado-tables>

Line by line, while the file is read: tornadoes of any other day (closed, compare, reserve, off limits, 2026) are dropped before
anything is made of them, and only their number stays unknown too. <work>/events is then what prepare.tornadoes reads.
"""
import csv
import datetime as dt
import gzip
import io
import os
import re
import sys

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
URL = "https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/"


def allowed(tables):
    import json

    read = lambda f: set(open(f).read().split())
    day = dt.date.fromisoformat
    proof = os.path.join(HERE, "..", "tornado-proof")
    shut = read(f"{HERE}/../tornado-ai/closed-days.txt") | read(f"{proof}/compare-days.txt") | read(f"{tables}/reserve-140.txt")
    off = json.load(open(f"{proof}/off-limits.json"))
    for a, b in off["two_weeks_each"]:
        n = (day(b) - day(a)).days
        shut |= {str(day(a) + dt.timedelta(k)) for k in range(n + 1)}
    mine = read(f"{tables}/older-days.txt") | read(f"{tables}/newer-days.txt")
    assert not mine & shut and max(mine) < off["closed_from"]
    beside = {str(day(d) + dt.timedelta(k)) for d in mine for k in (-1, 0, 1)}
    return mine, {d for d in beside - shut if d < off["closed_from"]}


def main(work, tables):
    os.makedirs(f"{work}/events", exist_ok=True)
    mine, may = allowed(tables)
    names = requests.get(URL, timeout=120).text
    for y in range(2020, 2026):
        name = max(re.findall(rf"StormEvents_details-ftp_v1\.0_d{y}_c\d+\.csv\.gz", names))
        r = requests.get(URL + name, timeout=600)
        r.raise_for_status()
        rows = csv.reader(io.TextIOWrapper(gzip.GzipFile(fileobj=io.BytesIO(r.content)), encoding="utf-8", errors="replace", newline=""))
        head, kept = next(rows), 0
        k, z, e = head.index("BEGIN_DATE_TIME"), head.index("CZ_TIMEZONE"), head.index("EVENT_TYPE")
        with gzip.open(f"{work}/events/{name}", "wt", newline="") as f:
            w = csv.writer(f)
            w.writerow(head)
            for q in rows:
                if q[e] != "Tornado":
                    continue
                t = dt.datetime.strptime(q[k], "%d-%b-%y %H:%M:%S") - dt.timedelta(hours=int(re.search(r"-?\d+$", q[z])[0]) + 12)
                if str(t.date()) in may:
                    w.writerow(q)
                    kept += 1
        print(name, kept, "kept", flush=True)
    print(len(mine), "days of my own,", len(may), "with their neighbours")


if __name__ == "__main__":
    main(*sys.argv[1:])
