"""
The radars' storm lists of the drawn days, only rows with a mesocyclone of rank 4 and more or a TVS.

  python lists.py draw                         days-first.txt, days-second.txt
  python lists.py get <folder> <list of days>  one request a day with a pause (Iowa Environmental Mesonet); what's there is kept
"""
import io
import os
import sys
import time

import numpy as np
import pandas as pd
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../tornado-low-wind"))
import days as D  # noqa: E402

URL = "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/nexrad_storm_attrs.py?sts={a}T11:00Z&ets={b}T13:00Z&radar=ALL&fmt=csv"


def draw():
    r, half = np.random.default_rng(20261224), ([], [])
    for m in range(1, 13):
        got = r.choice(sorted(d for d in D.FREE if int(d[5:7]) == m), 10, replace=False)
        half[0].extend(got[:5]), half[1].extend(got[5:])
    for name, h in zip(("first", "second"), half):
        open(f"{HERE}/days-{name}.txt", "w").write("\n".join(sorted(map(str, h))) + "\n")


def tidy(text):
    q = pd.read_csv(io.StringIO(text), dtype={"VALID": str}, low_memory=False)
    rank = pd.to_numeric(q.MESO.astype(str).str.extract(r"^(\d+)")[0], errors="coerce").fillna(0)
    rank = rank.where(q.MESO.astype(str).str.upper() != "MESO", 5)
    tvs = q.TVS.isin(["TVS", "ETVS"])
    q = q.assign(rank=rank.astype(int), tvs=tvs, t=pd.to_datetime(q.VALID, format="%Y%m%d%H%M", utc=True).astype("datetime64[s, UTC]").astype("int64"))
    keep = q[(q["rank"] >= 4) | q.tvs]
    o = keep[["t", "NEXRAD", "STORM_ID", "rank", "tvs", "MAX_DBZ", "MAZ_DBZ_H", "TOP", "VIL", "POSH", "MAX_SIZE", "RANGE", "DRCT", "SKNT", "LAT", "LON"]].copy()
    o.columns = ["t", "radar", "sid", "rank", "tvs", "dbz", "dbz_h", "top", "vil", "posh", "hail", "km", "from", "kt", "lat", "lon"]
    return o.drop_duplicates(["t", "radar", "sid"]).reset_index(drop=True), len(q)


def get(folder, days):
    os.makedirs(folder, exist_ok=True)
    days = [d for d in D.allowed(days) if not os.path.exists(f"{folder}/{d}.parquet")]
    for k, d in enumerate(days):
        for n in range(6):
            try:
                r = requests.get(URL.format(a=d, b=str((pd.Timestamp(d) + pd.Timedelta("1D")).date())), timeout=300)
                if r.status_code == 200 and r.text.startswith("VALID"):
                    break
                why = r.status_code
            except requests.RequestException as e:
                why = type(e).__name__
            print(d, why, flush=True)
            time.sleep(60 * (n + 1))
        else:
            raise SystemExit("the server doesn't want to; not asked further")
        q, n = tidy(r.text)
        q.to_parquet(f"{folder}/{d}.part")
        os.rename(f"{folder}/{d}.part", f"{folder}/{d}.parquet")
        print(k + 1, "/", len(days), d, n, "rows", len(q), "kept", flush=True)
        time.sleep(8)


if __name__ == "__main__":
    draw() if sys.argv[1] == "draw" else get(sys.argv[2], open(sys.argv[3]).read().split())
