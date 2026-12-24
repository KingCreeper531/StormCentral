"""Storm lists (Iowa State's archive) → the eligible cells, linked into storms by their movement."""
import json
import os

import numpy as np
import pandas as pd

from truth import km, moved

RANK, MAX_RANGE_KM, WORKING_S = 5, 150, 20 * 60
LINK_KM, LINK_S = 12, 20 * 60
EDGE_S = 10 * 60

RADARS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "radars.json")))


def eligible(csv):
    """Cells with rotation rank 5 or more or a TVS, listed by the nearest working radar within 150 km."""
    d = pd.read_csv(csv, dtype={"VALID": str}, usecols=["VALID", "NEXRAD", "AZIMUTH", "RANGE", "TVS", "MESO", "DRCT", "SKNT", "LAT", "LON"], low_memory=False)
    d = d[d.NEXRAD.isin(RADARS)]
    d["t"] = (pd.to_datetime(d.VALID, format="%Y%m%d%H%M") - pd.Timestamp(0)) // pd.Timedelta(seconds=1)
    scans = {r: np.unique(g.t.to_numpy()) for r, g in d.groupby("NEXRAD")}
    # How the cells of a radar move, for the ones that are too new to have a motion of their own.
    has = d[d.SKNT > 0]
    usual = has.groupby(["NEXRAD", "t"])[["DRCT", "SKNT"]].median()
    d["rank"] = pd.to_numeric(d.MESO, errors="coerce").fillna(0).astype(int)
    d["tvs"] = d.TVS.eq("TVS")
    e = d[((d["rank"] >= RANK) | d.tvs) & (d.RANGE <= MAX_RANGE_KM)].copy()
    names = sorted(scans)
    dist = np.stack([km(e.LAT.to_numpy(), e.LON.to_numpy(), *RADARS[r]) for r in names]) if len(e) else np.zeros((0, 0))
    own = dist[[names.index(r) for r in e.NEXRAD], np.arange(len(e))] if len(e) else []
    keep = np.ones(len(e), bool)
    for i, t in enumerate(e.t.to_numpy()):
        for j in np.flatnonzero(dist[:, i] < own[i] - 0.5):
            s = scans[names[j]]
            k = np.searchsorted(s, t)
            if (k < len(s) and s[k] - t <= WORKING_S) or (k and t - s[k - 1] <= WORKING_S):
                keep[i] = False
                break
    e = e[keep].sort_values(["t", "NEXRAD"], kind="stable")
    drct, sknt = e.DRCT.to_numpy(float).copy(), e.SKNT.to_numpy(float).copy()
    for i, (r, t) in enumerate(zip(e.NEXRAD, e.t)):
        if not sknt[i] > 0:
            drct[i], sknt[i] = usual.loc[(r, t)] if (r, t) in usual.index else (0.0, 0.0)
    speed = sknt * 0.000514444  # km/s; DRCT is where it comes from
    e["u"], e["v"] = -speed * np.sin(np.radians(drct)), -speed * np.cos(np.radians(drct))
    # The list gives whole kilometres of what the radar gives in whole nautical miles.
    e["rangeM"] = np.round(e.RANGE / 1.852).astype(int) * 1852
    return e.rename(columns={"NEXRAD": "radar", "AZIMUTH": "az", "LAT": "lat", "LON": "lon"})[["t", "radar", "az", "rangeM", "rank", "tvs", "lat", "lon", "u", "v"]].reset_index(drop=True)


def link(e):
    """Adds the storm's number to each cell."""
    storm = np.full(len(e), -1)
    last = {}  # storm → its last cell
    t, lat, lon, u, v = (e[c].to_numpy() for c in ("t", "lat", "lon", "u", "v"))
    n = 0
    for _, idx in e.groupby(["t", "radar"], sort=True).indices.items():
        now = t[idx[0]]
        last = {s: i for s, i in last.items() if now - t[i] <= LINK_S}
        pairs = []
        for s, i in last.items():
            dt = now - t[i]
            if dt <= 0 and e.radar[i] == e.radar[idx[0]]:
                continue
            la, lo = moved(lat[i], lon[i], u[i] * dt, v[i] * dt)
            for j, d in zip(idx, np.atleast_1d(km(la, lo, lat[idx], lon[idx]))):
                if d <= LINK_KM:
                    pairs.append((d, s, j))
        used = set()
        for d, s, j in sorted(pairs):
            if s in used or storm[j] >= 0:
                continue
            storm[j] = s
            used.add(s)
        for j in idx:
            if storm[j] < 0:
                storm[j] = n
                n += 1
            last[storm[j]] = j
    e["storm"] = storm
    return e


class Storm:
    def __init__(self, g):
        self.t = g.t.to_numpy(float)
        self.lat, self.lon, self.u, self.v = (g[c].to_numpy(float) for c in ("lat", "lon", "u", "v"))
        self.begin, self.end = self.t[0] - EDGE_S, self.t[-1] + EDGE_S

    def place(self, times):
        times = np.asarray(times, float)
        lat, lon = np.interp(times, self.t, self.lat), np.interp(times, self.t, self.lon)
        for k, i in ((times < self.t[0], 0), (times > self.t[-1], -1)):
            if k.any():
                dt = times[k] - self.t[i]
                lat[k], lon[k] = moved(self.lat[i], self.lon[i], self.u[i] * dt, self.v[i] * dt)
        return lat, lon
