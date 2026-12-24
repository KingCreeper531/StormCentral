"""
NOAA's national radar pictures (MRMS, highest echo over each place), one every 6 minutes where a storm is worth a look.

  python pictures.py <newer-days.parquet> <list of days> <out> [processes] [lowest chance, 0.01] [steps before, 6]

Taken: every 6-minute step in which a storm has a "net-line" chance of 0.01 or more, and the 36 minutes before.
Kept: echoes of 20 dBZ and more, whole dBZ, highest of 2 x 2 points (about 2 km). index.csv: step, time of the picture, real upload.
"""
import datetime as dt
import gzip
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np

U, P = "https://noaa-mrms-pds.s3.amazonaws.com/", "MergedReflectivityQCComposite_00.50"
STEP, BACK = 360, 6
UTC = dt.timezone.utc


def listing(d):
    import requests

    out, more = [], ""
    while True:
        r = requests.get(f"{U}?list-type=2&prefix=CONUS/{P}/{d}/&max-keys=1000{more}", timeout=60).text
        for k, up in re.findall(r"<Key>([^<]+\.grib2\.gz)</Key><LastModified>([^<]+)", r):
            t = dt.datetime.strptime(re.search(r"(\d{8}-\d{6})\.grib2", k)[1], "%Y%m%d-%H%M%S").replace(tzinfo=UTC).timestamp()
            out.append((t, dt.datetime.fromisoformat(up.replace("Z", "+00:00")).timestamp(), k))
        m = re.search(r"<NextContinuationToken>([^<]+)", r)
        if not m:
            return out
        import urllib.parse

        more = "&continuation-token=" + urllib.parse.quote(m[1], safe="")


def read(b):
    """The picture of a GRIB2 file in dBZ x 10, highest of 2 x 2 points. Straight from the PNG inside: several times faster than eccodes, same values."""
    import struct

    import cv2

    i, s = 16, {}
    while b[i : i + 4] != b"7777":
        n = int.from_bytes(b[i : i + 4], "big")
        s[b[i + 4]] = b[i : i + n]
        i += n
    x = s[5]
    r, (e, d) = struct.unpack(">f", x[11:15])[0], (int.from_bytes(x[k : k + 2], "big") for k in (15, 17))
    e, d = (-(v & 0x7FFF) if v & 0x8000 else v for v in (e, d))
    if (int.from_bytes(x[9:11], "big"), x[19], d) != (41, 16, 1) or s[6][5] != 255:
        raise ValueError("another packing")
    v = cv2.imdecode(np.frombuffer(s[7][5:], np.uint8), cv2.IMREAD_UNCHANGED)
    v = np.maximum(np.maximum(v[::2, ::2], v[1::2, ::2]), np.maximum(v[::2, 1::2], v[1::2, 1::2]))
    return r + v.astype(np.float32) * 2.0**e


def get(a):
    import requests

    out, step, k = a
    o = f"{out}/{step}.npy.gz"
    if not os.path.exists(o):
        for _ in range(4):
            try:
                r = requests.get(U + k, timeout=60)
                r.raise_for_status()
                v = read(gzip.decompress(r.content)) / 10
                break
            except Exception as e:
                why = e
        else:
            return step, repr(why)
        with gzip.open(o + ".part", "wb", 3) as f:
            np.save(f, np.where(v >= 20, np.rint(v), 0).astype(np.uint8))
        os.rename(o + ".part", o)
    return step, None


if __name__ == "__main__":
    import pandas as pd

    table, days, out = sys.argv[1:4]
    low, back = float(sys.argv[5]) if len(sys.argv) > 5 else 0.01, int(sys.argv[6]) if len(sys.argv) > 6 else BACK
    os.makedirs(out, exist_ok=True)
    n = pd.read_parquet(table, columns=["day", "known", "second"])
    n = n[n.day.isin(set(open(days).read().split())) & (n.second >= low)]
    s = np.unique(n.known.astype("int64").to_numpy() // 1000 // STEP)
    steps = np.unique((s[:, None] - np.arange(back + 1)).ravel())
    dates = sorted({dt.datetime.fromtimestamp(x * STEP, UTC).strftime("%Y%m%d") for x in steps})
    with ThreadPoolExecutor(8) as ex:
        files = sorted(f for x in ex.map(listing, dates) for f in x)
    first = {}
    for f in files:
        first.setdefault(int(f[0] // STEP), f)
    got = [(x, *first[x]) for x in steps if x in first]
    pd.DataFrame(got, columns=["step", "t", "up", "key"]).to_csv(f"{out}/index.csv", index=False)
    print(len(steps), "steps,", len(got), "with a picture", flush=True)
    bad = 0
    # Whole days in a mixed order (the same every time), so that a part already covers all seasons.
    mix = {x: i for i, x in enumerate(np.random.default_rng(1).permutation(sorted({(g[0] * STEP - 43200) // 86400 for g in got})))}
    got.sort(key=lambda g: (mix[(g[0] * STEP - 43200) // 86400], g[0]))
    with Pool(int(sys.argv[4]) if len(sys.argv) > 4 else 4) as p:
        for i, (step, why) in enumerate(p.imap_unordered(get, [(out, g[0], g[3]) for g in got], chunksize=4)):
            bad += why is not None
            if why or i % 1000 == 0:
                print(i, step, why or "", flush=True)
    print("done, broken:", bad)
