"""Storm cells of one year (rotating or not), 45 dBZ or more. usage: cells.py open|closed year   Closed days are dropped unread in 'open'."""
import sys
from common import *
which, y = sys.argv[1:3]; o = []
for d in pd.read_csv(f"{RAW}/str/structure-{y}.csv.gz", header=None, comment="#", names="t LON LAT WSR_ID CELL_ID RANGE AZIMUTH BASE_KFT TOP_KFT VIL DBZ DBZ_KFT".split(), usecols=["t", "LON", "LAT", "WSR_ID", "DBZ"], dtype={"t": str}, chunksize=3000000, on_bad_lines="skip"):
    d = d[(d.DBZ >= 45)]; d["t"] = pd.to_datetime(d.t, format="%Y%m%d%H%M%S", errors="coerce"); d = d[d.t.notna()]; d["day"] = day_of(d.t)
    d = d[(d.day >= 0) & (d.day < 7*len(day_table()))]; c = is_closed(d.day); o.append(d[~c] if which == "open" else d[c])
d = pd.concat(o); d["m"] = (d.t-EPOCH).dt.total_seconds()/60; d[["m", "LAT", "LON", "WSR_ID", "DBZ"]].astype({"DBZ": "int16"}).to_parquet(f"{PREP}/{which}-cells-{y}.parquet"); print(y, len(d))
