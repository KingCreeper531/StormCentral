"""The table for others:  python export.py <work> <joined.parquet,…> <out.parquet>      columns in README.md"""
import sys

import numpy as np

import base as B
import together as M

if __name__ == "__main__":
    work, joined, out = sys.argv[1:]
    d, days, x = M.table(work, f"{work}/t/storms_newer-days.txt", joined)
    o = d[["day", "t", "lat", "lon", "east", "north"]].assign(id=d.storm.astype(str))
    names = [f"{p}_{n}" for p in "fsta" for n in ("shear", "vrot", "jump", "antivrot", "folded", "age", "km", "max30", "mean30")] + M.ALL
    for n in names:
        o[n] = x[n].round(2).astype("float32")
    o["chance"] = M.chance(d, x, M.ONE + M.ALL).astype("float32")
    o["fold"] = d.day.map({q: B.T.fold(q) for q in days}).astype("int8")
    o = o[x.f_vrot.notna() | x.a_vrot.notna()]
    if set(o.day) - B.open_days() or not np.isfinite(o.t).all():
        raise SystemExit("a day that isn't open")
    o.to_parquet(out, compression="zstd", index=False)
    print(len(o), "rows", o.day.nunique(), "days")
