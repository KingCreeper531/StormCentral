"""
The same storm as a radar would have seen it from farther away.

A volume of the real radar (all tilts up to TOP degrees near the storm) is sampled again along the beams of a radar that stands on
the same line, r1 instead of r0 km from the storm:
  height    a gate far away lies higher: its values come from the real tilts around that height, moved back with the storm's
            motion to the time of the lowest one
  beam      wider: averaged across and up and down by what the farther beam (0.95 degrees) has more than the real one; the
            velocity weighs with the power of the echo, as in a radar
  weak echo gone where it falls below what a WSR-88D still sees at that distance (0 dBZ at 120 km, 6 dB less for half the way)
  noise     1 m/s on the velocity
The direction of the beam stays, because one radar measures only one component of the wind: the storm can't be seen from another side.
Not made: echo from beyond the clear range (purple haze), a beam bent by the air's layers, hills in the way.
"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
PATH1 = os.environ["PATH1"]  # a checkout of tornado-ai-2
sys.path[:0] = [os.path.join(HERE, "..", "tornado-ahead"), f"{PATH1}/tools/tornado-look/v2", f"{PATH1}/tools/tornado-look"]
import level2 as L  # noqa: E402
from turn import slope, three  # noqa: E402

RE, BEAM, TOP, GATE, REACH = L.RE, 0.95, 6.6, 0.25, 39.0
N, STEP = 72, 0.75
RANGES = [(-32.0, 80.0), (-60.0, 60.0), (-15.0, 25.0), (-15.0, 25.0), (0.2, 1.05)]
SUB = (np.arange(N * 3) + 0.5) * STEP / 3 - N * STEP / 2


def angle(h, r):
    """Elevation (degrees) whose beam is h km high at r km."""
    return np.degrees(np.arcsin(np.clip((h * h + 2 * RE * h - r * r) / (2 * r * RE), -1, 1)))


class Volume:
    """The tilts near a storm, each once (the first of its elevation), on rays of half a degree and gates of 250 m."""

    def __init__(self, buf, az, r0, top=TOP, more=0.0):
        self.az, self.r0, reach = az, r0, REACH + more
        self.half = min(np.degrees(np.arcsin(min(reach / r0, 0.95))) + 3, 80)
        cuts = L.volume(buf, az, self.half, want=("REF", "VEL", "RHO"), top=top)
        self.lo = max(r0 - reach - 3, 1)
        self.n, self.m = int(self.half * 4), int((r0 + reach + 3 - self.lo) / GATE)
        self.tilts = []
        for c in cuts:
            if c["t"] - cuts[0]["t"] > 420:
                break
            t = next((q for q in self.tilts if abs(q["el"] - c["el"]) < 0.2), None)
            if t is None:
                t = {"el": c["el"], "t": c["t"], "end": c["end"]}
                self.tilts.append(t)
            for k in ("REF", "VEL", "RHO"):
                if k in c and k not in t:
                    r = c[k + "_r"]
                    here = (r > self.lo - 2) & (r < r0 + reach + 5)  # only the part near the storm is unfolded
                    a, r = c[k][:, here], r[here]
                    if a.shape[1] < 20:
                        continue
                    if k == "VEL":
                        a = L.dealias(a, c["nyq"])
                        t["tv"], t["end"] = c["t"], c["end"]
                    t[k] = self.lay(a, c["az"], r)
        self.tilts = sorted((t for t in self.tilts if all(k in t for k in ("REF", "VEL", "RHO"))), key=lambda t: t["el"])

    def lay(self, a, az, r):
        off = (az - self.az + 180) % 360 - 180
        want = (np.arange(self.n) + 0.5) * 0.5 - self.half
        o = np.argsort(off)
        k = np.clip(np.searchsorted(off[o], want), 1, len(o) - 1)
        i = np.where(want - off[o][k - 1] < off[o][k] - want, o[k - 1], o[k])
        far = np.abs(off[i] - want) > 0.8
        g = self.lo + (np.arange(self.m) + 0.5) * GATE
        j = np.rint((g - r[0]) / (r[1] - r[0])).astype(int)
        ok = (j >= 0) & (j < a.shape[1])
        out = np.where(ok, a[i][:, np.clip(j, 0, a.shape[1] - 1)], np.nan)
        out[far] = np.nan
        return out.astype(np.float32)

    def at(self, t, e, n, east, north):
        """Indices of the gates of tilt t at places (km east and north of the radar at the lowest tilt's time)."""
        late = (t["tv"] - self.tilts[0]["tv"]) / 1000
        e, n = e + east * late, n + north * late
        off = (np.degrees(np.arctan2(e, n)) - self.az + 180) % 360 - 180
        i, j = np.floor((off + self.half) * 2).astype(int), np.floor((np.hypot(e, n) - self.lo) / GATE).astype(int)
        ok = (i >= 0) & (i < self.n) & (j >= 0) & (j < self.m)
        return np.clip(i, 0, self.n - 1), np.clip(j, 0, self.m - 1), ok

    def view(self, k, r1, east, north, rng):
        """Tilt k (0 or 1) of a radar r1 km away: reflectivity, velocity, correlation on its rays and gates; its first ray and gate."""
        a0, el = np.radians(self.az), self.tilts[k]["el"]
        half = np.ceil(np.degrees(np.arcsin(min(REACH / r1, 0.95))))
        ray, gate = np.radians((np.arange(int(4 * half)) + 0.5) * 0.5 - half), max(r1 - REACH, 1) + (np.arange(int(2 * REACH / GATE)) + 0.5) * GATE
        R, T = np.meshgrid(gate, ray)
        more = np.sqrt(max(r1**2 - self.r0**2, 0)) * np.radians(BEAM) / 2.355  # km: the added width, as a standard deviation
        size = R.shape
        P, PV, PC, G, W = np.zeros(size), np.zeros(size), np.zeros(size), np.zeros(size), 0.0  # G: the power that has a velocity
        els = np.array([t["el"] for t in self.tilts])
        for dx, wx in zip((-1.6, -0.8, 0, 0.8, 1.6), (0.278, 0.726, 1, 0.726, 0.278)):
            # The place on the ground, from the storm; then from the real radar.
            t = T + dx * more / R
            e = R * np.sin(a0 + t) + (self.r0 - r1) * np.sin(a0)
            n = R * np.cos(a0 + t) + (self.r0 - r1) * np.cos(a0)
            r = np.hypot(e, n)
            for dz, wz in zip((-1.2, 0, 1.2), (0.487, 1, 0.487)):
                W += wx * wz
                h = np.maximum(L.height(R, el) + dz * more, 0.05)
                q = np.clip(angle(h, r), els[0], None)
                up = np.clip(np.searchsorted(els, q, side="right"), 1, len(els) - 1) if len(els) > 1 else np.zeros(size, int)
                f = np.clip((q - els[up - 1]) / (els[up] - els[up - 1]), 0, 1)
                high = q > els[-1] + 0.5
                for b, tilt in enumerate(self.tilts):
                    w = np.where(up == b, f, 0) + np.where(up - 1 == b, 1 - f, 0)
                    use = (w > 0) & ~high
                    if not use.any():
                        continue
                    i, j, ok = self.at(tilt, e[use], n[use], east, north)
                    z, v, c = tilt["REF"][i, j], tilt["VEL"][i, j], tilt["RHO"][i, j]
                    ok &= np.isfinite(z)
                    p = np.where(ok, 10 ** (np.where(ok, z, 0) / 10), 0) * w[use] * wx * wz
                    P[use] += p
                    good = np.isfinite(v)
                    PV[use] += np.where(good, p, 0) * np.where(good, v, 0)
                    PC[use] += np.where(np.isfinite(c), p * np.nan_to_num(c), 0)
                    G[use] += np.where(good, p, 0)
        with np.errstate(divide="ignore", invalid="ignore"):
            z = 10 * np.log10(P / W)
            v = np.where(G >= 0.3 * P, PV / G, np.nan)
            c = PC / P
        gone = ~(z >= 20 * np.log10(R) - 41.6)
        z[gone] = v[gone] = c[gone] = np.nan
        return z, v + rng.normal(0, 1, size), c, np.degrees(ray), gate

    def own(self, k):
        t = self.tilts[k]
        return t["REF"], t["VEL"], t["RHO"], (np.arange(self.n) + 0.5) * 0.5 - self.half, self.lo + (np.arange(self.m) + 0.5) * GATE


def highest(r0, r1):
    """The highest tilt (degrees) that a view from r1 km needs of a radar r0 km away."""
    return min(TOP, float(angle(L.height(r1 + 15, 1.0) + 2.6 * np.sqrt(r1**2 - r0**2) * np.radians(BEAM) / 2.355, max(r0 - 15, 5))) + 1)


def square(views, az, r0, east, north, seen=None):
    """The two lowest tilts as seen → 5 × 72 × 72 bytes, as tornado-ahead's read.py lays them: up is where the storm goes.
    seen: the azimuth the views were taken around, if it isn't the storm's own."""
    seen = az if seen is None else seen
    turned = []
    for z, v, _, _, g in views:
        s = slope(three(np.where(np.nan_to_num(z, nan=-99) >= 5, v, np.nan)), g) * 1000
        s[:, g < 5] = np.nan
        turned.append(s)
    z, v, c, ray, g = views[0]
    a = np.radians(seen + ray)
    layers = [(z, 0), (v - (east * np.sin(a) + north * np.cos(a))[:, None], 0), (turned[0], 0), (turned[1], 1), (c, 0)]
    speed = np.hypot(east, north)
    ue, un = (east / speed, north / speed) if speed > 1 else (0.0, 1.0)
    up, side, a0 = -SUB[:, None], SUB[None, :], np.radians(az)
    e, n = r0 * np.sin(a0) + up * ue + side * un, r0 * np.cos(a0) + up * un - side * ue
    r, da = np.hypot(e, n), (np.degrees(np.arctan2(e, n)) - seen + 180) % 360 - 180
    out = np.zeros((5, N, N), np.uint8)
    for q, ((f, k), (lo, hi)) in enumerate(zip(layers, RANGES)):
        _, _, _, ray, g = views[k]
        i, j = np.floor((da - ray[0]) * 2 + 0.5).astype(int), np.floor((r - g[0]) / GATE + 0.5).astype(int)
        ok = (i >= 0) & (i < f.shape[0]) & (j >= 0) & (j < f.shape[1])
        x = np.where(ok, f[np.clip(i, 0, f.shape[0] - 1), np.clip(j, 0, f.shape[1] - 1)], np.nan).reshape(N, 3, N, 3).transpose(0, 2, 1, 3).reshape(N, N, 9)
        ok = np.isfinite(x)
        y = np.where(ok, x, -np.inf).max(2) if q in (2, 3) else np.where(ok, x, 0).sum(2) / np.maximum(ok.sum(2), 1)
        there = ok.any(2)
        out[q] = np.where(there, 1 + np.round((np.clip(np.where(there, y, lo), lo, hi) - lo) / (hi - lo) * 254), 0)
    return out
