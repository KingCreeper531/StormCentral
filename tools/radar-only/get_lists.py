"""The radars' storm lists as tornado-look/v2/lists.py fetches them, with the cell's number too (measure.py needs it).  python get_lists.py <out> <days.txt>"""
import io
import os
import sys
import time

import files  # noqa: F401
import pandas as pd
import requests

URL = "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/nexrad_storm_attrs.py?sts={a}T11:00Z&ets={b}T13:00Z&radar=ALL&fmt=csv"


def day(out, d):
    o = f"{out}/{d}.parquet"
    if os.path.exists(o):
        return 0
    for k in range(5):
        try:
            r = requests.get(URL.format(a=d, b=(pd.Timestamp(d) + pd.Timedelta(days=1)).date()), timeout=240)
            if r.status_code == 200 and r.text.startswith("VALID"):
                c = pd.read_csv(io.StringIO(r.text), dtype={"VALID": str, "STORM_ID": str}, low_memory=False)
                c["t"] = (pd.to_datetime(c.VALID, format="%Y%m%d%H%M") - pd.Timestamp(0)) // pd.Timedelta(seconds=1)
                c["tvs"], c["rank"] = c.TVS.eq("TVS"), pd.to_numeric(c.MESO, errors="coerce").fillna(0).astype("int8")
                c = c[["t", "NEXRAD", "STORM_ID", "AZIMUTH", "RANGE", "tvs", "rank", "POSH", "MAX_DBZ", "TOP", "VIL", "DRCT", "SKNT", "LAT", "LON"]]
                c = c.apply(lambda s: s if s.name in ("NEXRAD", "STORM_ID", "tvs", "rank", "t") else pd.to_numeric(s, errors="coerce").astype("float32"))
                c.to_parquet(o + ".part", compression="zstd")
                os.rename(o + ".part", o)
                return len(r.content)
        except requests.RequestException:
            pass
        time.sleep(15 * (k + 1))
    raise RuntimeError(f"no storm list for {d}")


if __name__ == "__main__":
    import which_days as D

    out, listed = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    a, size = time.time(), 0
    ds = D.may_read(open(listed).read().split())
    for d in ds:
        n = day(out, d)
        size += n
        if n:
            time.sleep(1.5)
    print(len(ds), "days", round(size / 1e6), "MB", round(time.time() - a), "s")
