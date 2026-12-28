"""What airports report falling when the app says a storm is over them, below 50 F and with a low top: for the words that take the storm's place. 2021 and 2022 only.  python fell.py <folder>"""
import glob
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import airports as A
import replay as R
from limits import never_touched

R.F = sys.argv[1]


def day(d):
    q, scans = A.storms(d)
    a = A.reports(d)
    out = []
    if not len(a):
        return pd.DataFrame()
    s = a.groupby("station").agg(lat=("lat", "first"), lon=("lon", "first"))
    by = dict(list(a.groupby("station")))
    for t in pd.date_range(d, periods=96, freq="15min"):
        c = A.now(q, scans, t)
        c["warned"] = False
        c["high"] = never_touched(c) | ~(c.top < 15)
        for i, st in enumerate(s.index):
            m = R.far(c.lat.to_numpy(), c.lon.to_numpy(), s.lat.iloc[i], s.lon.iloc[i]) <= 5
            if not m.any() or c.high[m].any():
                continue
            g = by[st]
            g = g[(g.valid >= t - pd.Timedelta(minutes=15)) & (g.valid <= t + pd.Timedelta(minutes=15))]
            if len(g) and g.tmpf.notna().any() and g.tmpf.mean() < 50:
                w = " ".join(g.wxcodes.fillna(""))
                out.append((d, st, t, g.tmpf.mean(), w))
    return pd.DataFrame(out, columns=["day", "station", "t", "temp", "wx"])


if __name__ == "__main__":
    days = [os.path.basename(f)[:10] for f in sorted(glob.glob(f"{R.F}/asos/20??-??-??.csv.gz"))]
    with Pool(4) as p:
        x = pd.concat(p.map(day, [d for d in days if d < "2023"]), ignore_index=True)
    x = x[~x.wx.str.contains("TS")]
    print(len(x), "moments at", x.station.nunique(), "airports on", x.day.nunique(), "days")
    for n, g in (("all", x), ("below 35 F", x[x.temp < 35]), ("35 to 50 F", x[x.temp >= 35])):
        w = g.wx
        heavy, any_ = w.str.contains(r"\+"), w.str.contains("RA|SN|DZ|PL|GS|UP|SG|FZ")
        mod = w.str.contains(r"(?:^|\s)(?:SH|FZ)?(?:RA|SN|PL)") & ~heavy
        print(f"  {n}: {len(g)}; heavy {100 * heavy.mean():.0f} of 100, moderate at most {100 * mod.mean():.0f}, light only {100 * (any_ & ~heavy & ~mod).mean():.0f}, nothing falling {100 * (~any_).mean():.0f}; snow in it {100 * w.str.contains('SN').mean():.0f}")
