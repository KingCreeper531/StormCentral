"""Raw yearly files -> one table per year. usage: prep.py open|closed year...   'open' drops closed days before anything is counted."""
import sys, os, glob, pandas as pd, numpy as np
from common import *
which = sys.argv[1]
COLS = "ZTIME LON LAT WSR_ID CELL_ID STR_RANK SCIT_ID RANGE AZIMUTH LL_ROT_VEL LL_DV LL_BASE DEPTH_KFT DPTH_STMRL MAX_RV_KFT MAX_RV_KTS TVS MOTION_DEG MOTION_KTS MSI".split()
for y in sys.argv[2:]:
    parts = []
    for f in sorted(glob.glob(f"{RAW}/mda/mda-{y}*.csv.gz")):
        for d in pd.read_csv(f, names=COLS, comment="#", dtype={"ZTIME": str, "STR_RANK": str, "SCIT_ID": str}, chunksize=400000, on_bad_lines="skip"):
            d["t"] = pd.to_datetime(d.ZTIME, format="%Y%m%d%H%M%S", errors="coerce"); d = d[d.t.notna()]
            d["day"] = day_of(d.t); d = d[(d.day >= 0) & (d.day < 7*len(day_table()))]; c = is_closed(d.day)
            d = d[~c] if which == "open" else d[c]
            d["low_topped"] = d.STR_RANK.str.endswith(("L", "S"))
            d["rank"] = pd.to_numeric(d.STR_RANK.str.extract(r"(\d+)")[0], errors="coerce")
            parts.append(d.drop(columns=["ZTIME"]))
    d = pd.concat(parts)
    d.to_parquet(f"{PREP}/{which}-{y}.parquet"); print(y, len(d), flush=True)
