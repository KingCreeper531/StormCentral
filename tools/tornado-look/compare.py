"""
Step B: TorNet's tornadic samples, gate by gate, against what the app's decoder makes of the same raw volumes.

  python compare.py <folder with TorNet .nc files> <decode.cjs> <tornet.onnx> <out.csv> [how many] [modes]

Modes: app (the app's own unfolding), guide (folds from the weather service's unfolded velocity). TorNet's velocity
is the yardstick, but not perfect: it has holes and wrong folds of its own (see RESULT.md).
"""
import csv
import datetime as dt
import glob
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

import radar
from network import Network

NAMES = ["DBZ", "VEL", "KDP", "RHOHV", "ZDR", "WIDTH"]


def sample(path):
    import xarray as xr

    with xr.open_dataset(path) as d:
        x = np.concatenate([np.transpose(d[v].values[-1], (2, 0, 1)) for v in NAMES] + [np.transpose(d.range_folded_mask.values[-1], (2, 0, 1)).astype("f4")])
        return x.astype("f4"), float(d.azimuth_limits[0]) + 30, float(d.range_limits[0]) + 30000, d.nyquist_velocity.values[-1].astype(float), int(float(d.attrs["ef_number"]))


def nearest(files, t, most=30):
    k = min(files, key=lambda x: abs(x - t), default=None)
    return None if k is None or abs(k - t) > most else files[k]


def guides(site3, day, t):
    """The weather service's velocity files for both tilts: super-resolution, or the older one."""
    out = []
    for codes in (("N0G", "N0U"), ("NAG", "NAU")):
        out.append(next((f[0] for c in codes if (f := nearest(radar.level3_files(site3, c, day), t))), None))
    return out


def prepare(path):
    kind, d, h, icao, *_ = os.path.basename(path).split("_")
    day = dt.datetime.strptime(d + h, "%y%m%d%H%M%S").replace(tzinfo=radar.UTC)
    t = int(day.timestamp())
    key = nearest(radar.volumes(icao, day), t, 60)
    if key is None:
        return path, None, None
    kdp = [(nearest(radar.level3_files(icao[1:], c, day), t) or [None])[0] for c in ("N0K", "NAK")]
    return path, key, radar.fetch(key, kdp, guides(icao[1:], day, t))


def near_rotation(v, az0, range0):
    """Within 10 km of the strongest change of velocity across the beam (3 radials to each side), from 5 km out."""
    r = np.maximum((range0 + 125 + 250 * np.arange(240)) / 1000, 0.5)
    a = np.radians(az0 + 0.25 + 0.5 * np.arange(120))
    w = np.where(np.isnan(v), 0, v)
    n = (~np.isnan(v)).astype(float)
    box = lambda x: x[:, :-2] + x[:, 1:-1] + x[:, 2:]
    w3, n3 = box(w), box(n)
    left, right = sum(np.roll(w3, k, 0) for k in (1, 2, 3)), sum(np.roll(w3, -k, 0) for k in (1, 2, 3))
    nl, nr = sum(np.roll(n3, k, 0) for k in (1, 2, 3)), sum(np.roll(n3, -k, 0) for k in (1, 2, 3))
    ok = (nl >= 7) & (nr >= 7)
    s = np.where(ok, np.abs(right / np.maximum(nr, 1) - left / np.maximum(nl, 1)) / (r[1:-1] * np.radians(2.0)), 0)
    s[:3] = s[-3:] = 0
    s[:, r[1:-1] < 5] = 0
    i, j = np.unravel_index(np.argmax(s), s.shape)
    x, y = r * np.sin(a)[:, None], r * np.cos(a)[:, None]
    return np.hypot(x - x[i, j + 1], y - y[i, j + 1]) <= 10


def main(folder, script, model, out, n=40, modes="app,guide"):
    files = sorted(glob.glob(os.path.join(folder, "**", "TOR_*.nc"), recursive=True))[: int(n)]
    dec, net = radar.Decoder(script), Network(model, 2)
    rows, equal = [], {c: [] for c in NAMES + ["MASK"]}
    with ThreadPoolExecutor(10) as ex:
        for path, key, got in ex.map(prepare, files):
            if key is None or got[0] is None:
                print("no volume for", os.path.basename(path))
                continue
            x, az, rng, vn, ef = sample(path)
            theirs = float(net(x[None], [rng - 30000])[0])
            mine = {}
            for m in modes.split(","):
                info, y = radar.decode(dec, key, got[0], got[1], [(az, rng)], got[2], m)
                if y is None:
                    print("not decoded:", key, info.get("why"))
                    break
                mine[m] = y[0], float(net(y, [rng - 30000])[0]), info
            else:
                for c, name in enumerate(NAMES + ["MASK"]):
                    if name != "VEL":
                        a, b = x[2 * c : 2 * c + 2], y[0][2 * c : 2 * c + 2]
                        equal[name].append(((np.abs(a - b) <= 0.005) | (np.isnan(a) & np.isnan(b))).mean())
                for t in (0, 1):
                    a = x[2 + t]
                    near = near_rotation(a, az - 30, rng - 30000)
                    row = {"radar": key.split("/")[3], "volume": key, "tilt": info["angles"][t], "azimuth": az % 360, "range_km": round(rng / 1000, 3), "ef": ef, "nyquist_ms": round(float(vn[t]), 2)}
                    for m, (y, p, _) in mine.items():
                        b = y[2 + t]
                        both = ~np.isnan(a) & ~np.isnan(b)
                        off = both & (np.abs(a - b) > vn[t])
                        row |= {"gates": int(both.sum()), f"off_{m}": int(off.sum()), "gates_near": int((both & near).sum()), f"off_near_{m}": int((off & near).sum())}
                        row[f"score_{m}"] = round(p, 4)
                        row["tornet_holes"] = int((np.isnan(a) & ~np.isnan(b)).sum())
                    rows.append(row | {"score_tornet": round(theirs, 4)})
    with open(out, "w", newline="") as f:
        w = csv.DictWriter(f, rows[0].keys())
        w.writeheader()
        w.writerows(rows)
    print(len(rows) // 2, "samples; gates equal to TorNet's:", {k: round(float(np.mean(v)), 5) for k, v in equal.items() if v})
    for m in modes.split(","):
        g = lambda k: sum(r[k] for r in rows)
        d = np.array([abs(r[f"score_{m}"] - r["score_tornet"]) for r in rows[::2]])
        s = np.array([r[f"score_{m}"] - r["score_tornet"] for r in rows[::2]])
        print(f"{m}: a fold off {g('off_' + m) / g('gates'):.3%} of all gates, {g('off_near_' + m) / g('gates_near'):.3%} near the rotation; scores within .02: {(d <= 0.02).sum()} of {len(d)}, middle {np.median(d):.4f}, mean {d.mean():.4f}, biggest {d.max():.3f}, lean {s.mean():+.4f}")


if __name__ == "__main__":
    main(*sys.argv[1:])
