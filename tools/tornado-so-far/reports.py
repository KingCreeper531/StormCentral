"""
Local Storm Reports of tornadoes, with the time they were first sent, from the raw product texts (Iowa Environmental Mesonet).

  python reports.py <folder> <days.txt>        one file a storm day (12 to 12 UTC); what is there already isn't asked for again

The archive's ready-made tables don't do: their product_id names the LAST product a report stood in, often the evening's summary.
"""
import datetime as dt
import gzip
import os
import re
import sys
import time

import numpy as np
import pandas as pd
import requests

UTC = dt.timezone.utc
URL = "https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py"
HOURS = 4
HEAD = re.compile(r"^\w{4}\d{2} (\w{4}) (\d{2})(\d{2})(\d{2})", re.M)
LOCAL = re.compile(r"^(\d{1,2}?)(\d{2}) (AM|PM) (\w{3,4}) \w{3} (\w{3}) +(\d{1,2}) (\d{4})", re.M | re.I)
ROW = re.compile(r"^(\d{2})(\d{2}) (AM|PM) +(.+?) {2,}(.+?) +(\d+\.\d+)N +(\d+\.\d+)W *\n(\d{2})/(\d{2})/(\d{4})(.*)$", re.M | re.I)


def fetch(folder, day):
    path = f"{folder}/{day}.txt.gz"
    if os.path.exists(path):
        return
    a, out = dt.datetime.fromisoformat(day), []
    for h in range(12, 36, HOURS):
        s, e = a + dt.timedelta(hours=h), a + dt.timedelta(hours=h + HOURS)
        for k in range(6):
            try:
                r = requests.get(URL, params={"pil": "LSR", "sdate": f"{s:%Y-%m-%dT%H:%MZ}", "edate": f"{e:%Y-%m-%dT%H:%MZ}", "limit": 9999, "fmt": "text"}, timeout=180)
                if r.status_code == 200 and ("LSR" in r.text or "ERROR: Could not Find" in r.text):
                    break
            except requests.RequestException:
                pass
            time.sleep(10 * (k + 1))
        else:
            raise RuntimeError(f"no texts for {day}")
        out.append(r.text)
        time.sleep(0.3)
    with gzip.open(path + ".part", "wt") as f:
        f.write("\003".join(out))
    os.rename(path + ".part", path)


def hour(h, half):
    return int(h) % 12 + 12 * (half.upper() == "PM")


def products(text):
    """(sent, seconds from local time to UTC, office, text) of every product."""
    for p in text.split("\003"):
        m, q = HEAD.search(p), LOCAL.search(p)
        if not m or not q:
            continue
        local = dt.datetime.strptime(f"{q[7]} {q[5].title()} {q[6]}", "%Y %b %d") + dt.timedelta(hours=hour(q[1], q[3]), minutes=int(q[2]))
        # The heading's day and time are UTC; its month is the one nearest to the local date.
        near = [local.date() + dt.timedelta(k) for k in (-1, 0, 1)]
        d = [x for x in near if x.day == int(m[2])]
        if not d:
            continue
        sent = dt.datetime(d[0].year, d[0].month, d[0].day, int(m[3]), int(m[4]))
        off = round((sent - local).total_seconds() / 3600) * 3600
        yield sent.replace(tzinfo=UTC).timestamp(), off, m[1], p


def load(folder, days, kinds=("TORNADO",)):
    """The first sending of every report with its event inside the storm day."""
    rows = []
    for d in days:
        b = dt.datetime.fromisoformat(d).replace(tzinfo=UTC).timestamp() + 12 * 3600
        got = []
        with gzip.open(f"{folder}/{d}.txt.gz", "rt") as f:
            for sent, off, office, p in products(f.read()):
                for m in ROW.finditer(p):
                    if m[4].strip().upper() in kinds:
                        t = dt.datetime(int(m[10]), int(m[8]), int(m[9]), hour(m[1], m[3]), int(m[2]), tzinfo=UTC).timestamp() + off
                        got.append((d, t, sent, float(m[6]), -float(m[7]), office, m[11][-18:].strip().upper(), m[5].strip().upper()))
        seen = {}
        for g in sorted(got, key=lambda g: g[2]):
            k = (g[1], round(g[3], 2), round(g[4], 2), g[5])
            if k not in seen and b <= g[1] < b + 86400:
                seen[k] = g
        rows += seen.values()
    return pd.DataFrame(rows, columns=["day", "event", "sent", "lat", "lon", "office", "source", "city"])


if __name__ == "__main__":
    folder, listed = sys.argv[1:]
    os.makedirs(folder, exist_ok=True)
    for i, d in enumerate(open(listed).read().split()):
        fetch(folder, d)
    print("done", i + 1)
