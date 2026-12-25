"""
When could the radars' storm lists really be read? Upload times of the radars' own files on open days.

  python list_delay.py <work> <days.txt> [NCR]     <work>/st from prepare.py; NCR: the file with the storm table, NST: storm tracks, NMD: rotation

For every scan in which version 1's storms were listed: the file's upload after the listed minute. The judge counts 7.5 minutes.
"""
import datetime as dt
import re
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd

import prepare

UTC, BUCKET = dt.timezone.utc, "https://unidata-nexrad-level3.s3.amazonaws.com"


def files(k, code):
    out = []
    for key, up, _ in prepare.radar.listing(BUCKET, f"{k[0]}_{code}_{k[1]:%Y_%m_%d}_"):
        m = re.search(r"_(\d{4}(?:_\d\d){5})$", key)
        if m:
            out.append((dt.datetime.strptime(m[1], "%Y_%m_%d_%H_%M_%S").replace(tzinfo=UTC).timestamp(), up))
    return np.array(sorted(out)).reshape(-1, 2)


def main(work, listed_days, code="NCR"):
    need = {}
    for d in open(listed_days).read().split():
        for x in pd.read_parquet(f"{work}/st/{d}.parquet")[["t", "radar"]].drop_duplicates().itertuples():
            need.setdefault((x.radar, dt.datetime.fromtimestamp(x.t, UTC).date()), []).append(x.t)
    with ThreadPoolExecutor(16) as ex:
        got = dict(zip(need, ex.map(lambda k: files(k, code), need)))
    late, none = [], 0
    for k, ts in need.items():
        for t in ts:
            i = np.flatnonzero((got[k][:, 0] >= t - 1) & (got[k][:, 0] < t + 60))
            if len(i) and got[k][i[0], 1] - t < 86400:
                late.append(got[k][i[0], 1] - t)
            else:
                none += 1
    m = np.array(late) / 60
    print(f"{len(m)} scans, {none} without a file; minutes after the listed minute, 5/25/50/75/90/95/99 of 100: {np.percentile(m, [5, 25, 50, 75, 90, 95, 99]).round(1).tolist()}")
    print(f"later than 7.5 minutes {100 * (m > 7.5).mean():.1f} of 100, than 10 minutes {100 * (m > 10).mean():.1f}")


if __name__ == "__main__":
    main(*sys.argv[1:])
