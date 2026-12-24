"""
Our storms as one flat table a set of days, for joining with other work; every chance is from a model that hasn't learned from that day.

  python export.py <work> <table folder> <first step's scores> <network's tables or -> <second step's scores or -> <way> <list of days> <out.parquet>
"""
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd

import report as R
import train as T

J = R.J
LOW = 0.004  # below this chance a storm has no look and no say (stack.py)
WANT = ["_y", "_t", "_track", "_up", "_lat", "_lon", "_east", "_north", "_ptor10", "c_range"]


def one(a):
    import shapely

    folder, first, nets, second, way, truth, d, war = a
    t = T.Table(folder, d, WANT)
    c, p = t.c, np.load(f"{first}/all-{d}.npy").astype(float)
    k = np.flatnonzero(p >= LOW)
    late = c["_up"] + R.O.CALC_S
    z = np.load(f"{truth}/{d}.npz")
    if not (len(p) == len(z["y"]) == len(late)):
        raise SystemExit(f"{d}: tables of different length")
    warned = np.zeros(len(late), bool)
    for w in war:
        i = k[(late[k] >= w["t0"]) & (late[k] < w["t1"])]
        warned[i] |= shapely.contains_xy(w["area"], c["_lon"][i], c["_lat"][i])
    r = {"day": d, "storm": c["_track"][k].astype(np.int32), "known": np.ceil(late[k]).astype(np.int64)}
    r |= {n: c["_" + n][k].astype(np.float32) for n in ("lat", "lon", "east", "north")}
    r |= {"km_radar": c["c_range"][k].astype(np.float32), "first": p[k].astype(np.float32), "probtor10": c["_ptor10"][k].astype(np.float32)}
    if nets != "-":
        n = np.load(f"{nets}/{d}.npz")
        if len(n["n_here"]) != len(p):
            raise SystemExit(f"{d}: network's table of different length")
        r |= {o: n[i][k].astype(np.float32) for i, o in (("n_here", "net"), ("n_max30", "net_max30"), ("n_mean30", "net_mean30"), ("n_age", "net_age"), ("n_km", "net_km"))}
    if second != "-":
        r["second"] = np.load(f"{second}/{way}-{d}.npy")[k].astype(np.float32)
    r |= {"right": z["y"][k], "minutes": (z["ahead"][k] / 60).astype(np.float32), "before_warning": z["free"][k], "warned_here": warned[k]}
    return pd.DataFrame(r), int(z["y"].sum()), int(z["y"][k].sum()), len(p)


if __name__ == "__main__":
    work, folder, first, nets, second, way, listed, out = sys.argv[1:]
    ds = T.days(folder, listed)
    war = J.prepare.warnings(work)
    near = {d: [w for w in war if w["t0"] < R.O.begins(d) + 90000 and w["t1"] > R.O.begins(d) - 3600] for d in ds}
    with ProcessPoolExecutor(2) as ex:
        got = list(ex.map(one, [(folder, first, nets, second, way, f"{work}/unw", d, near[d]) for d in ds], chunksize=4))
    t = pd.concat([g[0] for g in got if len(g[0])], ignore_index=True)
    t["known"] = pd.to_datetime(t["known"], unit="s", utc=True).astype("datetime64[s, UTC]")
    for q in t.select_dtypes("float32"):
        t[q] = t[q].round(4)
    t["day"] = t["day"].astype("category")
    t.to_parquet(out, compression="zstd", compression_level=15, index=False)
    print(out, len(ds), "days", len(t), "rows of", sum(g[3] for g in got), "; right rows", sum(g[2] for g in got), "of", sum(g[1] for g in got))
