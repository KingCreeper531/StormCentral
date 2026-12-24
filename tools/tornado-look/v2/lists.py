"""
The radars' storm lists (Iowa State's archive) of whole days, 12 to 12 UTC with an hour before and after, as small tables.

  python lists.py <out> <list of days>      one request a day, with a pause
"""
import datetime as dt
import io
import os
import sys
import time

import pandas as pd
import requests

URL = "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/nexrad_storm_attrs.py?sts={a}T11:00Z&ets={b}T13:00Z&radar=ALL&fmt=csv"


def day(out, d):
    o = f"{out}/{d}.parquet"
    if os.path.exists(o):
        return None
    a = dt.date.fromisoformat(d)
    for k in range(6):
        try:
            r = requests.get(URL.format(a=a, b=a + dt.timedelta(1)), timeout=240)
            if r.status_code == 200 and r.text.startswith("VALID"):
                c = pd.read_csv(io.StringIO(r.text), dtype={"VALID": str}, low_memory=False)
                c["t"] = (pd.to_datetime(c.VALID, format="%Y%m%d%H%M") - pd.Timestamp(0)) // pd.Timedelta(seconds=1)
                c["tvs"], c["rank"] = c.TVS.eq("TVS"), pd.to_numeric(c.MESO, errors="coerce").fillna(0).astype("int8")
                c = c[["t", "NEXRAD", "AZIMUTH", "RANGE", "tvs", "rank", "POSH", "MAX_DBZ", "TOP", "VIL", "DRCT", "SKNT", "LAT", "LON"]]
                c = c.apply(lambda s: s if s.name in ("NEXRAD", "tvs", "rank", "t") else pd.to_numeric(s, errors="coerce").astype("float32"))
                # Which radars were working, also when only cells without rotation are left out.
                c.to_parquet(o + ".part", compression="zstd")
                os.rename(o + ".part", o)
                return len(c)
        except requests.RequestException:
            pass
        time.sleep(20 * (k + 1))
    raise RuntimeError(f"no storm list for {d}")


if __name__ == "__main__":
    out, days = sys.argv[1], open(sys.argv[2]).read().split()
    os.makedirs(out, exist_ok=True)
    for d in days:
        n = day(out, d)
        if n is not None:
            print(d, n, flush=True)
            time.sleep(1.5)
