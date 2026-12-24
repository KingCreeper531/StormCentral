"""To look at, not to count: the newest low scans of some radars around a storm of the table.  python picture.py <work> <day> <storm> <minute of row> <out.png> <site>…  (three letters; airport radars as T:DFW)"""
import datetime as dt
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

import base as B
import radar
import sweep
from storms import RADARS
from count import AIR, UTC


def newest(site, code, t):
    f = radar.level3_files(site, code, dt.datetime.fromtimestamp(t, UTC).date())
    k = max((k for k, (_, up) in f.items() if up <= t), default=None)
    return None if k is None else (k, sweep.read(radar.get(f"{radar.L3}/{f[k][0]}").content))


def window(ax, s, at, lat, lon, km, what):
    y, x = (lat - at[0]) * 111.195, (lon - at[1]) * 111.195 * np.cos(np.radians(lat))
    az = np.radians(s["az"])
    r = (np.arange(s["v"].shape[1]) + 0.5 + s["first"]) * s["gate_km"]
    far = np.hypot(x, y)
    j = np.flatnonzero(abs(r - far) < km * 1.5)
    X, Y = np.sin(az)[:, None] * r[j] - x, np.cos(az)[:, None] * r[j] - y
    near = (np.hypot(X, Y) < km * 1.5)
    st = {"velocity": dict(cmap="RdYlGn_r", vmin=-40, vmax=40), "reflectivity": dict(cmap="turbo", vmin=-5, vmax=70)}[what]
    size = max(2, 9 * s["gate_km"] / 0.25)
    if what == "velocity":
        f = near & s["folded"][:, j]
        ax.scatter(X[f], Y[f], c="purple", s=size, lw=0, marker="s", alpha=0.4)
    ok = near & np.isfinite(s["v"][:, j])
    ax.scatter(X[ok], Y[ok], c=s["v"][:, j][ok], s=size, lw=0, marker="s", **st)
    ax.add_patch(plt.Circle((0, 0), 7, fill=False))
    ax.set(xlim=(-km, km), ylim=(-km, km), aspect="equal")
    return far


if __name__ == "__main__":
    work, day, storm, minute, out, *sites = sys.argv[1:]
    d, _ = B.storms(work)
    g = d[(d.day == day) & (d.storm == int(storm))]
    r = g.iloc[(g.t - float(minute)).abs().argmin()]
    fig, ax = plt.subplots(2, len(sites), figsize=(5 * len(sites), 10), squeeze=False)
    for c, s in enumerate(sites):
        air = s.startswith("T:")
        s = s[2:] if air else s
        at = AIR[s][:2] if air else RADARS[s]
        for k, (code, what) in enumerate((("TV0", "velocity"), ("TZ0", "reflectivity")) if air else (("N0G", "velocity"), ("N0B", "reflectivity"))):
            got = newest(s, code, r.t - 40)
            if got is None:
                continue
            back = (r.t - 40 - got[0]) / 1000
            la, lo = r.lat - r.north * back / 111.195, r.lon - r.east * back / (111.195 * np.cos(np.radians(r.lat)))
            far = window(ax[k, c], got[1], at, la, lo, 20, what)
            ax[k, c].set_title(f"{s} {code} {far:.0f} km, {(r.t - got[0]) / 60:.1f} min old")
    fig.suptitle(f"{day} storm {storm}, {dt.datetime.fromtimestamp(r.t, UTC):%H:%M:%S}, chance {r.second:.2f}, right {r.right}")
    fig.tight_layout()
    fig.savefig(out, dpi=60)
