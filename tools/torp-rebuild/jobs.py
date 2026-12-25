"""
The scans to read for the published form: for every report point the volumes of the nearest radar that begin within 5 minutes of it.

  python jobs.py <storm events folder> <out.jsonl> <first day> <last day>

One line per volume: {"key", "t": its begin, "points": [[report, lat, lon, t, off]…] of the reports within reach}
"""
import datetime as dt
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import requests

from level2 import BASE, get
from reports import km, points, radars, reports

UTC = dt.timezone.utc


def volumes(icao, day):
    out, token = {}, ""
    while True:
        r = get(f"{BASE}/?list-type=2&prefix={day:%Y/%m/%d}/{icao}/" + (f"&continuation-token={requests.utils.quote(token, safe='')}" if token else ""))
        for k, size in re.findall(r"<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>", r.text):
            m = re.search(r"(\d{8})_(\d{6})(?:_V\d\d)?(?:\.gz)?$", k)
            if m and int(size) > 100_000:
                out[int(dt.datetime.strptime(m[1] + m[2], "%Y%m%d%H%M%S").replace(tzinfo=UTC).timestamp())] = k
        t = re.search(r"<NextContinuationToken>([^<]+)<", r.text)
        if not t:
            return out
        token = t[1]


def build(folder, first, last, threads=32):
    a, b = (dt.datetime.fromisoformat(d).replace(tzinfo=UTC).timestamp() for d in (first, last))
    p = points(reports(folder, range(int(first[:4]), int(last[:4]) + 1)))
    p = p[(p.t >= a) & (p.t < b + 86400)].reset_index(drop=True)
    names, at = zip(*radars().items())
    at = np.array(at)
    d = np.stack([km(la, lo, p.lat.to_numpy(), p.lon.to_numpy()) for la, lo in at], 1)
    p["radar"], p["far"] = np.array(names)[d.argmin(1)], d.min(1)
    p = p[p.far <= 230]
    need = sorted({(r, dt.datetime.fromtimestamp(t + s, UTC).date()) for r, t in zip(p.radar, p.t) for s in (-400, 400)})
    with ThreadPoolExecutor(threads) as ex:
        lists = dict(zip(need, ex.map(lambda n: volumes(*n), need)))
    jobs = {}
    for icao, q in p.groupby("radar"):
        vol = {t: k for (r, _), v in lists.items() if r == icao for t, k in v.items()}
        if not vol:
            continue
        ts = np.array(sorted(vol))
        for r in q.itertuples():
            for t in ts[np.searchsorted(ts, r.t - 300) : np.searchsorted(ts, r.t + 300, "right")]:
                j = jobs.setdefault(vol[t], {"key": vol[t], "t": int(t), "points": []})
                # The Doppler cut comes at most a minute and a half after the volume's begin, and the link is 90 seconds wide.
                if -90 <= r.t - t <= 240:
                    j["points"].append([r.id, round(r.lat, 4), round(r.lon, 4), int(r.t), r.off])
    return sorted(jobs.values(), key=lambda j: (j["t"], j["key"]))


if __name__ == "__main__":
    folder, out, first, last = sys.argv[1:]
    js = build(folder, first, last)
    with open(out, "w") as f:
        for j in js:
            f.write(json.dumps(j) + "\n")
    print(len(js), "volumes", sum(len(j["points"]) for j in js), "points")
