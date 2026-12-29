"""
The 30 numbers of RADAR-ONLY.md and the mark's place (31), for every row at the reading border or above. No outcome is read here.

  python ideas.py <rows> <folder of first.py> <lists> <looks>[,…] <nets>[,…] <days.txt> <out>
      <looks>: tables of slim_tables.py (<name>.parquet and <name>-far.parquet); <nets>: tables of nets.py; "-" for none
      → <out>/<day>.parquet: row, storm, t, the places, first, the 30 numbers, lat31, lon31 (empty: the mark stays at today's place)

Every look counts from its last used ray + 55 s (the ten numbers of the whole storm from the end of its highest used cut), and for 12 minutes from its start
unless the branch had it otherwise. What isn't there is NaN; with.py makes it 0 after scaling, as the rule says.
"""
import importlib.util
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import stand_in as S  # sets paths
import chains
import storms

HERE = os.path.dirname(os.path.abspath(__file__))


def other(name, *path):
    s = importlib.util.spec_from_file_location(name, os.path.join(HERE, "..", *path))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


sys.modules.setdefault("reports", type(sys)("reports"))  # past.py asks for reports; its A and B parts aren't used here
PAST = other("past", "tornado-so-far", "past.py")
MOVE = other("measure", "tornado-moves", "measure.py")
import scan  # noqa: E402

KM, READING, READY_S, OLD_S, HALF_S = 111.195, 0.02049, 55, 720, 1800
WHOLE = ["depth", "depth_change", "mid", "vrot_change", "tilt", "column", "column_change", "overhang", "cross", "top_div"]
NUMBERS = [*WHOLE, "wide", "wide_change", "growth", "A", "W", "debris_now", "debris_half", "c1_age", "c2_before", "c3_peaks", "c4_mean", "c5_near",
           "right", "along", "right_more", "m_max30", "h_max30", "r_km2", "r_in", "r_side"]
assert len(NUMBERS) == 30
PLACE = dict(reach=15, speed=10, ahead=0.03, right=0.59)  # tornado-scans/place-setting.json


def nearest(start, want, off):
    """Index of the look nearest to a moment, within `off` seconds; -1 if there is none."""
    if not len(start):
        return -1
    i = int(np.abs(start - want).argmin())
    return i if abs(start[i] - want) <= off else -1


def past(d, need):
    """18 to 22, by past.py's own functions, from the first chance of all rows at 0.004 and above (d in order of time)."""
    t, la, lo, p, s = (d[c].to_numpy(float) for c in ("t", "lat", "lon", "first", "storm"))
    out = {k: np.full(len(d), np.nan) for k in PAST.C}
    for k in np.unique(s[need]):
        j = np.flatnonzero(s == k)
        tt, pp = t[j], p[j]
        for n, i in enumerate(j):
            if not need[i]:
                continue
            ago = tt[n] - tt[: n + 1]
            b, h, two = (ago >= 1800) & (ago <= 7200), ago <= 3600, ago <= 7200
            out["c1_age"][i] = min((tt[n] - tt[0]) / 60, 180)
            out["c2_before"][i] = PAST.logit(pp[: n + 1][b].max() if b.any() else PAST.LOW)
            out["c4_mean"][i] = PAST.logit(pp[: n + 1][h].mean())
            out["c3_peaks"][i] = PAST.peaks(pp[: n + 1][two])
    for i in np.flatnonzero(need):
        a, b = np.searchsorted(t, t[i] - 7200), np.searchsorted(t, t[i], side="right")
        k = np.arange(a, b)
        k = k[s[k] != s[i]]
        k = k[PAST.km(la[i], lo[i], la[k], lo[k]) <= 200]
        best = pd.Series(p[k]).groupby(s[k]).max().sum() if len(k) else 0.0
        out["c5_near"][i] = np.log1p(best)
    return out


def motion(d, need, lists, day):
    """23 to 25: tornado-moves' `right`, `along`, `right_more`, its lines unchanged; at every row instead of every ten minutes."""
    out = {k: np.full(len(d), np.nan) for k in ("right", "along", "right_more")}
    L = pd.read_parquet(f"{lists}/{day}.parquet")
    e = storms.link(chains.eligible(L))
    ch = {s: (g.t.to_numpy(float), g.lat.to_numpy(float), g.lon.to_numpy(float), g.u.to_numpy(float) * 1000, g.v.to_numpy(float) * 1000, g.radar.to_numpy(), g.STORM_ID.to_numpy())
          for s, g in e.sort_values("t", kind="stable").groupby("storm")}
    o = L[(L["rank"] < 3) & ~L.tvs & (L.SKNT > 0) & (L.RANGE <= 150) & (L.MAX_DBZ >= 40)].sort_values("t", kind="stable")
    ot, ola, olo = o.t.to_numpy(float), o.LAT.to_numpy(float), o.LON.to_numpy(float)
    sp, dr = o.SKNT.to_numpy(float) * 0.514444, np.radians(o.DRCT.to_numpy(float))
    ou, ov = -sp * np.sin(dr), -sp * np.cos(dr)
    for i in np.flatnonzero(need):
        q = d.iloc[i]
        now = q.t
        t, la, lo, u, v, rad, name = ch[int(q.storm)]
        j = np.flatnonzero(t + MOVE.LIST_S <= now)[-1]
        same = MOVE.kept(t, rad, name, j)
        a, b = np.searchsorted(ot, now - MOVE.LIST_S - 900), np.searchsorted(ot, now - MOVE.LIST_S, side="right")
        r = np.hypot(*MOVE.km_to(ola[a:b], olo[a:b], q.lat, q.lon))
        near = np.flatnonzero((r <= 150) & (r > 10)) + a
        if len(near) < 5:
            continue
        W = np.median(ou[near]), np.median(ov[near])
        w = np.hypot(*W)
        if w < 3:
            continue
        E, N = W[0] / w, W[1] / w
        line = MOVE.fitted(t[same], la[same], lo[same], t[j], 0, 1801)
        if line:
            V = (line[0] + u[j]) / 2, (line[1] + v[j]) / 2
            out["right"][i], out["along"][i] = (V[0] - W[0]) * N - (V[1] - W[1]) * E, (V[0] - W[0]) * E + (V[1] - W[1]) * N
        new, old = MOVE.fitted(t[same], la[same], lo[same], t[j], 0, 1201), MOVE.fitted(t[same], la[same], lo[same], t[j], 1200, 3601)
        if new and old:
            out["right_more"][i] = (new[0] - old[0]) * N - (new[1] - old[1]) * E
    return out


def view(lat, lon, east, north):
    """28 to 30, as tornado-early's learn.py `view`."""
    dy, dx = 111.2 * (scan.SLAT - lat[:, None]), 111.2 * (scan.SLON - lon[:, None]) * np.cos(np.radians((scan.SLAT + lat[:, None]) / 2))
    r = np.hypot(dx, dy)
    k, i = np.argsort(r, 1)[:, :2], np.arange(len(r))
    a = r[i, k[:, 0]]
    x, y = dx[i, k[:, 0]] / np.maximum(a, 1), dy[i, k[:, 0]] / np.maximum(a, 1)
    return dict(r_km2=r[i, k[:, 1]], r_in=east * x + north * y, r_side=east * y - north * x)


def place(q, x, r):
    """31: the strongest rotation of 10 m/s or more (the weaker of both tilts) within 15 km of the expected place, in look x of radar place; carried on to the row's time."""
    if not isinstance(x.spots, str):
        return None
    s = scan.SITES.index(x.site)
    # The look's middle on the ground: the expected place at the scan, by the row that asked for it.
    best = None
    for e, n, _, vrot, _, vrot2 in json.loads(x.spots):
        w = min(vrot, vrot2)
        if w < PLACE["speed"]:
            continue
        la, lo = r["mla"] + n / KM, r["mlo"] + e / (KM * np.cos(np.radians(r["mla"])))
        dt = (q.t - (x.start + 30)) / 1000
        la, lo = la + q.north * dt / KM, lo + q.east * dt / (KM * np.cos(np.radians(la)))
        off = np.hypot((la - q.ela) * KM, (lo - q.elo) * KM * np.cos(np.radians(la)))
        if off <= PLACE["reach"] and (best is None or w > best[0]):
            best = w, la, lo
    if best is None:
        return None
    v = np.hypot(q.east, q.north)
    e, n = (q.east / v, q.north / v) if v > 1 else (0.0, 0.0)
    x_, y_ = PLACE["ahead"] * e + PLACE["right"] * n, PLACE["ahead"] * n - PLACE["right"] * e
    return best[1] + y_ / KM, best[2] + x_ / (KM * np.cos(np.radians(best[1])))


def looks(files, day, end=""):
    got = []
    for f in files:
        f = f.replace(".parquet", f"{end}.parquet")
        got.append(pd.read_parquet(f, filters=[("day", "==", day)]))
    return pd.concat(got, ignore_index=True)


def one(a):
    day, folder, first, lists, files, nets, out = a
    p = np.load(f"{first}/chances/{day}.npy")
    d = pd.read_parquet(f"{folder}/{day}.parquet", columns=["storm", "t", "lat", "lon", "east", "north"]).assign(row=np.arange(len(p)), first=p)
    every = dict(tuple(d.sort_values("t", kind="stable").groupby("storm")))
    d = d[p >= 0.004].sort_values("t", kind="stable", ignore_index=True)
    need = d["first"].to_numpy() >= READING
    x = {k: np.full(len(d), np.nan) for k in (*NUMBERS, "lat31", "lon31")}
    if not need.any():
        return day, 0, {}
    m = S.J.at_tornado(d)
    d["ela"], d["elo"] = m.lat, m.lon
    x |= past(d, need) | motion(d, need, lists, day) | view(*(d[c].to_numpy(float) for c in ("lat", "lon", "east", "north")))
    near, far = looks(files, day), looks(files, day, "-far")
    near = near.sort_values("start", kind="stable")
    N, F = dict(tuple(near.groupby("storm"))), dict(tuple(far.sort_values("start", kind="stable").groupby("storm")))
    rows = {k: g for k, g in d.groupby("storm")}
    for k in np.unique(d.storm[need]):
        g, f = N.get(k), F.get(k)
        if g is None:
            continue
        r = rows[k]
        c = {q: g[q].to_numpy(float) for q in ("start", "end", "whole_from", "wide", "couplet", "debris", "b_vrot", "w_end", "km", *WHOLE)}
        deep, items = g.spots.notna().to_numpy() | np.isfinite(c["w_end"]), list(g.itertuples())
        rt, rla, rlo, re, rn = (every[k][q].to_numpy(float) for q in ("t", "lat", "lon", "east", "north"))
        for i in r.index[need[r.index]]:
            q, t = d.iloc[i], d.t.iat[i]
            fresh = c["start"] >= t - OLD_S
            j = np.flatnonzero(fresh & (c["whole_from"] <= t))
            if len(j):
                for n in WHOLE:
                    x[n][i] = c[n][j[-1]]
            low = (c["end"] + READY_S <= t)
            j = np.flatnonzero(fresh & low & np.isfinite(c["wide"]))
            if len(j):
                j = j[-1]
                x["wide"][i] = c["wide"][j]
                before = np.where(np.isfinite(c["wide"]), c["start"], -1e12)
                for back in (720, 360):
                    b = nearest(before, c["start"][j] - back, 180)
                    if b >= 0 and b != j:
                        x["wide_change"][i] = c["wide"][j] - c["wide"][b]
                        break
            j = np.flatnonzero(fresh & low & np.isfinite(c["couplet"]))
            if len(j):
                j, before = j[-1], np.where(np.isfinite(c["couplet"]), c["start"], -1e12)
                b = [nearest(before, c["start"][j] - v, 240) for v in (960, 1440)]
                if min(b) >= 0:
                    x["growth"][i] = c["couplet"][j] - (c["couplet"][b[0]] + c["couplet"][b[1]]) / 2
            j = np.flatnonzero(low & (c["start"] >= t - HALF_S) & np.isfinite(c["debris"]))
            if len(j):
                x["debris_half"][i] = np.log1p(c["debris"][j].max())
                if c["start"][j[-1]] >= t - OLD_S:
                    x["debris_now"][i] = np.log1p(c["debris"][j[-1]])
            v = {}
            j = np.flatnonzero(low & (c["start"] >= t - HALF_S) & np.isfinite(c["b_vrot"]))
            for n in j:
                v[items[n].site] = max(v.get(items[n].site, 0), c["b_vrot"][n])
            if f is not None:
                w = f[(f.end + READY_S <= t) & (f.start >= t - HALF_S) & f.vrot.notna()]
                for s, z in zip(w.site, w.vrot):
                    v[s] = max(v.get(s, 0), z)
            if v:
                x["m_max30"][i], x["h_max30"][i] = np.mean(list(v.values())), max(v.values())
            j = np.flatnonzero(fresh & low & deep)
            if len(j) and isinstance(items[j[-1]].spots, str):
                z = items[j[-1]]
                # Where the look's middle was: the expected place at the scan, by the storm's newest row then (read.py, `moved`).
                n = max(np.searchsorted(rt, z.start + 75, side="right") - 1, 0)
                s = np.hypot(re[n], rn[n])
                b = dict(zip(("mla", "mlo"), _expected(rla[n], rlo[n], re[n], rn[n], z.start + 30 - rt[n])))
                got = place(q, z, b)
                if got:
                    x["lat31"][i], x["lon31"][i] = got
    o = pd.concat([d, pd.DataFrame({k: v for k, v in x.items() if k not in ("A", "W")})], axis=1)[need]
    if nets != ["-"]:
        w = pd.concat([pd.read_parquet(f, filters=[("day", "==", day)]) for f in nets]).drop(columns="day")
        o = o.merge(w, on="row", how="left", validate="one_to_one")
    else:
        o["A"], o["W"] = np.nan, np.nan
    o[["row", "storm", "t", "lat", "lon", "east", "north", "first", *NUMBERS, "lat31", "lon31"]].to_parquet(f"{out}/{day}.parquet", index=False)
    return day, len(o), {k: int(np.isfinite(o[k].to_numpy(float)).sum()) for k in (*NUMBERS, "lat31")}


def _expected(la, lo, e, n, dt):
    """read.py's `moved(r, t, True)` for plain numbers."""
    import read as V

    r = type("r", (), dict(lat=la, lon=lo, east=e, north=n, t=0.0))
    return V.moved(r, dt, True)


if __name__ == "__main__":
    folder, first, lists, files, nets, listed, out = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    with Pool(4) as p:
        r = p.map(one, [(d, folder, first, lists, files.split(","), nets.split(","), out) for d in open(listed).read().split()], chunksize=1)
    n = sum(x[1] for x in r)
    print(len(r), "days", n, "rows; of 100 with a value:", {k: round(100 * sum(x[2].get(k, 0) for x in r) / n, 1) for k in (*NUMBERS, "lat31")})
