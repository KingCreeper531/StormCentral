"""The model's forecast that was out at each warning, 14 MB an hour of forecast and none of it kept. pip install h5py numpy; python 3-forecasts.py FOLDER"""

import json, subprocess, io, concurrent.futures as cf, numpy as np, h5py, os, sys

P = sys.argv[1].rstrip("/") + "/"
S = json.load(open(P + "sample.json"))
th = json.load(open(P + "thresholds.json"))
want = np.array(sorted(int(x) for x in th))
runs = sorted({e["run"] for e in S})


def one(a):
    r, h = a
    d, H = r.split()
    u = f"https://storage.googleapis.com/national-water-model/nwm.{d}/short_range/nwm.t{H}z.short_range.channel_rt.f{h:03d}.conus.nc"
    b = subprocess.run(["curl", "-s", "--fail", "--retry", "2", "-m", "90", u], capture_output=True).stdout
    if not b:
        return r, h, None
    with h5py.File(io.BytesIO(b)) as f:
        i = f["feature_id"][:]
        q = f["streamflow"]
        v = q[:].astype(float).ravel()
        s = float(q.attrs["scale_factor"][0]) if "scale_factor" in q.attrs else 1
        o = np.argsort(i)
        k = np.searchsorted(i, want, sorter=o)
        k = np.clip(k, 0, len(i) - 1)
        ix = o[k]
        ok = i[ix] == want
        x = np.where(ok & (v[ix] >= 0), v[ix] * s * 35.3147, np.nan)
    return r, h, x


out = {}
with cf.ProcessPoolExecutor(4) as ex:
    for r, h, x in ex.map(one, [(r, h) for r in runs for h in range(1, 13)]):
        if x is None:
            print("missing", r, h)
            continue
        out[f"{r}|{h}"] = [None if np.isnan(v) else round(float(v), 2) for v in x]
json.dump(dict(want=[str(w) for w in want], q=out), open(P + "nwm.json", "w"))
print(len(out), "files")
