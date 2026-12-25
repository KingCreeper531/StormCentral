"""
Cuts the surroundings of each storm out of the radar volumes that began 43 to 11 minutes before T (Level II on Amazon).

  python fetch.py <used.parquet> <out folder>      [downloads at a time, 4: Amazon gets no more than that from all scripts together]
"""
import gzip
import os
import pickle
import re
import sys
import zlib
from multiprocessing import Pool

import numpy as np
import pandas as pd

import level2 as L
from air import get
from where import HERE, WORK, check

URL = "https://unidata-nexrad-level2.s3.amazonaws.com"
HALF = 24
WANT = ("REF", "VEL", "ZDR", "RHO")


def listing(radar, day):
    b = get(f"{URL}/?list-type=2&prefix={day:%Y/%m/%d}/{radar}/")
    out = {}
    for k in re.findall(r"<Key>([^<]+)</Key>", (b or b"").decode()):
        m = re.search(r"/\w{4}(\d{8})_(\d{6})(_V\d\d)?(\.gz)?$", k)
        if m:
            out[(pd.Timestamp(m[1] + m[2]) - pd.Timestamp(0)).total_seconds()] = k
    return out


def place(r):
    """Where the storm's cell is at a time, km east and north of the radar (from the storm list's range and azimuth-free way)."""
    w = r["way"]
    return lambda t: (np.interp(t, w.t, w.x), np.interp(t, w.t, w.y))


def storm(r):
    f = f"{OUT}/{r['name']}.pkl"
    if os.path.exists(f):
        return None
    t = r["t"]
    ks = {}
    for d in {pd.Timestamp(t - 2700, unit="s").floor("D"), pd.Timestamp(t, unit="s").floor("D")}:
        ks |= listing(r["radar"], d)
    at, out, size = place(r), [], 0
    for k in sorted(ks):
        if not t - 43 * 60 <= k <= t - 11 * 60:
            continue
        buf = get(f"{URL}/{ks[k]}")
        if buf is None:
            continue
        size += len(buf)
        if buf[:2] == b"\x1f\x8b":  # files up to 2016 are zipped as a whole too
            buf = gzip.decompress(buf)
        try:
            x, y = at(k + 150)
            d = np.hypot(x, y)
            cuts = L.volume(buf, np.degrees(np.arctan2(x, y)) % 360, np.degrees(np.arcsin(min(0.99, HALF / d))), WANT, 20)
        except Exception as e:  # a broken file mustn't stop the rest
            out.append(dict(k=k, why=f"{type(e).__name__}: {e}"[:100]))
            continue
        for c in cuts:
            for m in WANT:
                if m in c:
                    q = (c[m + "_r"] > d - HALF) & (c[m + "_r"] < d + HALF)
                    c[m], c[m + "_r"] = c[m][:, q].astype(np.float16), c[m + "_r"][q].astype(np.float32)
        out.append(dict(k=k, cuts=cuts))
    with open(f + ".part", "wb") as h:
        h.write(zlib.compress(pickle.dumps(out), 3))
    os.rename(f + ".part", f)
    return len(out), size


def jobs(src, part):
    s = pd.read_parquet(src)
    w = pd.read_parquet(f"{WORK}/way-{part}.parquet")
    st = pd.read_json(f"{HERE}/radars.json", orient="index")
    js = []
    g = dict(list(w[w.name.isin(s.name)].groupby("name")))
    for r in s.to_dict("records"):
        q = g[r["name"]].sort_values("t")
        la, lo = st.loc[r["radar"], ["lat", "lon"]]
        # Along the great circle, so that it fits the radar's own azimuths.
        a, b, d = np.radians(la), np.radians(q.lat), np.radians(q.lon - lo)
        c = np.sin(a) * np.sin(b) + np.cos(a) * np.cos(b) * np.cos(d)
        km = 6371 * np.arccos(np.clip(c, -1, 1))
        az = np.arctan2(np.sin(d) * np.cos(b), np.cos(a) * np.sin(b) - np.sin(a) * np.cos(b) * np.cos(d))
        r["way"] = pd.DataFrame(dict(t=q.t, x=km * np.sin(az), y=km * np.cos(az), mesh=q.mesh, lead=q.lead))
        js.append(r)
    return js


if __name__ == "__main__":
    src, OUT = sys.argv[1], sys.argv[2]
    check("closed" if "closed" in src else "open")
    os.makedirs(OUT, exist_ok=True)
    js = jobs(src, "closed" if "closed" in src else "open")
    n = size = 0
    with Pool(int(sys.argv[3]) if len(sys.argv) > 3 else 4) as p:
        for i, r in enumerate(p.imap_unordered(storm, js)):
            if r:
                n, size = n + r[0], size + r[1]
            if i % 20 == 0:
                print(i, "of", len(js), n, "volumes", round(size / 1e9, 1), "GB", flush=True)
    print("done", n, round(size / 1e9, 1))
