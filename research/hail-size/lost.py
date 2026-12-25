"""Reports of 1.5 inches or more without a listed storm within 10 km: was there one a little farther, at any radar?   python lost.py <folder> first|second"""
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.csv as csv

import table as T

folder, half = sys.argv[1:]


def year(y):
    days = set(open(f"days-{half}.txt").read().split())
    l = pd.read_parquet(f"{folder}/lost-{y}.parquet")
    l = l[l.day.isin(days) & (l["size"] >= 1.5)]
    t = csv.read_csv(f"{folder}/swdi/hail-{y}.csv.gz", csv.ReadOptions(column_names=T.NAMES, skip_rows=3), csv.ParseOptions(invalid_row_handler=lambda r: "skip"), csv.ConvertOptions(column_types={"time": pa.string(), "size": pa.float32(), "lat": pa.float64(), "lon": pa.float64()}, include_columns=["time", "lon", "lat", "size"]))
    days8 = pa.array(sorted({pd.Timestamp(x, unit="s").strftime("%Y%m%d%H") for x in np.r_[l.t, l.t - 1200]}))
    c = t.filter(pc.is_in(pc.utf8_slice_codeunits(t["time"], 0, 10), value_set=days8)).to_pandas()
    c["t"] = (pd.to_datetime(c.time, format="%Y%m%d%H%M%S") - pd.Timestamp(0)).dt.total_seconds()
    c = c.sort_values("t")
    out = []
    for q in l.itertuples():
        i, j = np.searchsorted(c.t, [q.t - 1200, q.t + 300])
        d = np.hypot((c.lat.to_numpy()[i:j] - q.lat) * T.KM, (c.lon.to_numpy()[i:j] - q.lon) * T.KM * np.cos(np.radians(q.lat)))
        z = c["size"].to_numpy()[i:j]
        big = [float(z[d <= r].max()) if (d <= r).any() else 0.0 for r in (10, 20, 30)]
        near = T.TREE.query(T.xyz(q.lat, q.lon))[0][0]
        out.append((y, q.day, *big, near))
    return pd.DataFrame(out, columns=["year", "day", "in10", "in20", "in30", "radar"])


if __name__ == "__main__":
    with Pool(3) as p:
        a = pd.concat(p.map(year, range(2016, 2026)[::-1], chunksize=1))
    print(len(a), "reports of 1.5 inches or more without a listed storm within 10 km")
    print("  nearest radar under 10 km away:", int((a.radar < 10).sum()), "; over 200 km:", int((a.radar > 200).sum()))
    for k in ("in10", "in20", "in30"):
        n = pd.cut(a[k], [-1, 0.1, 0.9, 1.1, 1.6, 2.1, 2.9, 99], labels=["no cell", "up to 0.75", "1.00", "1.25-1.50", "1.75-2.00", "2.25-2.75", "3.00+"]).value_counts(sort=False)
        print(f"  largest listed size at any radar within {k[2:]} km, 20 minutes before to 5 after:", n.to_dict())
    print("  by year:", a.year.value_counts().sort_index().to_dict(), "; days with the most:", a[a.in30 < 0.1].day.value_counts().head(6).to_dict(), "(no cell within 30 km)")
