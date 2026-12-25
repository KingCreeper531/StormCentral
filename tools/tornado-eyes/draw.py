"""
Draws each storm's low scans of the half hour before the marked time, all the same way (LOOKING.md). No outcome is read.

  python draw.py <list.csv> <out folder> [numbers…]     list: number, time (UTC, ISO or epoch), lat, lon, east, north (m/s); site if it has one
"""
import datetime as dt
import os
import sys
import types
import warnings
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.environ["PATH1"] + "/tools/tornado-look"]
warnings.filterwarnings("ignore")
import level2 as L  # noqa: E402
import look as K  # noqa: E402
import radar  # noqa: E402
from storms import RADARS  # noqa: E402

UTC, KM, HALF, BACK = dt.timezone.utc, 111.195, 20, 30 * 60
READY = 25  # a cut's last ray has to lie so long before the marked time


def where(site, lat, lon):
    la, lo = RADARS[site]
    y = (lat - la) * KM
    return (lon - lo) * KM * np.cos(np.radians((lat + la) / 2)), y


def nearest(lat, lon):
    return sorted(RADARS, key=lambda s: np.hypot(*where(s, lat, lon)))


def scans(site, x):
    """All low cuts (below 1.2 degrees) near the storm that were there in time: Doppler ones with the surveillance cut before."""
    vol = {}
    for d in {dt.datetime.fromtimestamp(x.t - o, UTC).date() for o in (0, BACK)}:
        vol |= radar.volumes("K" + site if len(site) == 3 else site, d)
    use = [k for s, k in sorted(vol.items()) if x.t - BACK - 420 <= s <= x.t]
    out = []

    def one(key):
        r = radar.get(f"{radar.L2}/{key}")
        if r is None:
            return []
        # The middle of its way in this half hour, and rays enough for all of it.
        x1, y1 = where(site, x.lat, x.lon)
        way = BACK / 1000
        x0, y0 = x1 - x.east * way / 2, y1 - x.north * way / 2
        d, reach = np.hypot(x0, y0), np.hypot(x.east, x.north) * way / 2 + HALF * 1.5
        half = 180 if d < reach * 1.2 else min(np.degrees(np.arcsin(reach / d)) + 3, 180)
        return L.volume(r.content, np.degrees(np.arctan2(x0, y0)) % 360, half, want=("REF", "VEL", "SW", "RHO"), top=1.2)

    with ThreadPoolExecutor(3) as ex:
        for cuts in ex.map(one, use):
            last = {}
            for c in sorted(cuts, key=lambda c: c["t"]):
                e = round(c["el"], 1)
                if "RHO" in c:
                    last = {"el": e, "c": c}
                if "VEL" in c and x.t - BACK <= c["t"] and c["end"] + READY <= x.t:
                    out.append((c, last["c"] if last and abs(last["el"] - e) < 0.2 else None))
    return out


def grid(c, name, x0, y0, n=200):
    """Nearest gate on a square around the place."""
    r = c.get(name + "_r")
    if r is None:
        return np.full((n, n), np.nan)
    g = np.linspace(-HALF, HALF, n)
    X, Y = np.meshgrid(x0 + g, y0 + g)
    R, A = np.hypot(X, Y), np.degrees(np.arctan2(X, Y)) % 360
    az = c["az"]
    o = np.argsort(az)
    s = np.r_[az[o][-1] - 360, az[o], az[o][0] + 360]
    i = np.searchsorted(s, A)
    i = np.where(A - s[i - 1] < s[np.minimum(i, len(s) - 1)] - A, i - 1, i)
    miss = np.abs(s[np.clip(i, 0, len(s) - 1)] - A) > 1.2
    row = np.r_[o[-1], o, o[0]][np.clip(i, 0, len(s) - 1)]
    j = np.rint((R - r[0]) / (r[1] - r[0])).astype(int)
    bad = miss | (j < 0) | (j >= c[name].shape[1])
    v = c[name][row, np.clip(j, 0, c[name].shape[1] - 1)]
    return np.where(bad, np.nan, v)


def draw(x, out):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    sites = [x.site] if isinstance(getattr(x, "site", None), str) and x.site else nearest(x.lat, x.lon)[:2]
    for site in sites:
        got = scans(site, x)
        if got:
            break
    if not got:
        return x.n, "no scans"
    low = min(c["el"] for c, _ in got)
    first, second = [g for g in got if g[0]["el"] < low + 0.25], [g for g in got if g[0]["el"] >= low + 0.25]
    pick = []
    for m in (28, 21, 14, 9, 4.5, 0):  # nearest to so many minutes before, each once
        c = min((g for g in first if not any(g is p for p in pick)), key=lambda g: abs((x.t - g[0]["t"]) / 60 - m), default=None)
        if c is not None:
            pick.append(c)
    pick = sorted(pick, key=lambda g: g[0]["t"]) + second[-1:]
    fig, ax = plt.subplots(4, len(pick), figsize=(3.55 * len(pick), 14.4), squeeze=False)
    d0 = np.hypot(*where(site, x.lat, x.lon))
    for k, (c, s) in enumerate(pick):
        b = c["t"] - x.t
        la, lo = x.lat + x.north * b / 1000 / KM, x.lon + x.east * b / 1000 / KM / np.cos(np.radians(x.lat))
        x0, y0 = where(site, la, lo)
        g = np.linspace(-HALF, HALF, 200)
        X, Y = np.meshgrid(x0 + g, y0 + g)
        # Unfolded as elsewhere, on the rays near the storm, only where there is an echo.
        ref = K.Cut(c, "VEL", x0, y0).other("REF") if "REF" in c else None
        v = {**c}
        r = c["VEL_r"]
        rr = c.get("REF_r")
        raw = c["VEL"]
        if rr is not None:
            j = np.clip(np.rint((r - rr[0]) / (rr[1] - rr[0])).astype(int), 0, c["REF"].shape[1] - 1)
            raw = np.where(np.nan_to_num(c["REF"][:, j], nan=-99) >= 0, raw, np.nan)
        near = (r > max(np.hypot(x0, y0) - 45, 1)) & (r < np.hypot(x0, y0) + 45)
        u = np.full(raw.shape, np.nan, np.float32)
        u[:, near] = L.dealias(raw[:, near], c["nyq"])
        # Gates it leaves out as noise (often the edge between towards and away) come back, on the fold nearest to those around.
        around = np.stack([np.roll(np.roll(u, a, 0), b, 1) for a in (-2, -1, 0, 1, 2) for b in (-3, -1, 0, 1, 3)])
        mid = np.nanmedian(around, 0)
        back = np.isnan(u) & np.isfinite(raw) & np.isfinite(mid)
        u = np.where(back, raw + 2 * c["nyq"] * np.round((mid - raw) / (2 * c["nyq"])), u)
        v["VEL"] = u
        R = np.hypot(X, Y)
        srv = grid(v, "VEL", x0, y0) - (x.east * X + x.north * Y) / R
        z = grid(s if s is not None and "REF" in s else c, "REF", x0, y0)
        rho = grid(s, "RHO", x0, y0) if s is not None else np.full_like(z, np.nan)
        rho = np.where(np.nan_to_num(z, nan=-99) >= 10, rho, np.nan)
        for a, f, cm, lo_, hi in ((0, z, "turbo", -5, 70), (1, srv, "RdYlGn_r", -40, 40), (2, grid(c, "SW", x0, y0), "magma", 0, 14), (3, rho, "Spectral", 0.6, 1.02)):
            p = ax[a, k]
            p.set_facecolor("#202020")
            p.imshow(f, origin="lower", extent=(-HALF, HALF, -HALF, HALF), cmap=cm, vmin=lo_, vmax=hi, interpolation="nearest")
            p.plot(0, 0, "+", color="white", ms=9, mew=1)
            p.set_xticks([-10, 0, 10]), p.set_yticks([-10, 0, 10]), p.tick_params(labelsize=7, length=2)
            p.grid(color="white", alpha=0.18, lw=0.5)
        ax[0, k].set_title(f"{-b / 60:.1f} min before, {c['el']:.1f} deg", fontsize=10)
        q = np.hypot(x0, y0)
        for a in (0, 1):
            ax[a, k].annotate("", xy=(-x0 / q * 19, -y0 / q * 19), xytext=(-x0 / q * 14, -y0 / q * 14), arrowprops=dict(arrowstyle="->", color="cyan", lw=1.4))
    for a, t in enumerate(("reflectivity", "velocity, storm-relative (red away)", "spectrum width", "correlation")):
        ax[a, 0].set_ylabel(t, fontsize=10)
    fig.suptitle(f"storm {x.n}   {site}, {d0:.0f} km   moving {np.hypot(x.east, x.north):.0f} m/s towards {np.degrees(np.arctan2(x.east, x.north)) % 360:.0f}   fold {pick[-1][0]['nyq']:.0f} m/s", fontsize=11)
    fig.tight_layout(rect=(0, 0, 1, 0.985))
    fig.savefig(f"{out}/{x.n}.png", dpi=72)
    plt.close(fig)
    return x.n, f"{site} {d0:.0f} km, {len(first)} low scans, {len(second)} second"


def safe(a):
    try:
        return draw(*a)
    except Exception as e:
        return a[0].n, f"FAILED {type(e).__name__}: {e}"[:150]


if __name__ == "__main__":
    q = pd.read_csv(sys.argv[1])
    os.makedirs(sys.argv[2], exist_ok=True)
    if len(sys.argv) > 3:
        q = q[q.n.isin([int(v) for v in sys.argv[3:]])]
    with Pool(4) as p:
        for r in p.imap_unordered(safe, [(x, sys.argv[2]) for x in map(lambda r: types.SimpleNamespace(**r), q.to_dict("records"))]):
            print(*r, flush=True)
