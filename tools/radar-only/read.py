"""
One day's raw radar and storm lists → one table of storms and scans. No outcome is read anywhere here.

  python read.py <rows> <folder of first.py> <decode-one.cjs> <out> <days.txt> [processes] [near|far|all]

near (<day>.parquet): each volume of the radar nearest to a storm is fetched once. For every storm worth a look (LOOK):
  the turning's maps of the two lowest tilts around the listed place (tornado-look/v2/turn.py), 7 x 8 x 15
and for storms that are, or within half an hour get, above the reading border (an eighth of the first step's level, RADAR-ONLY.md, point 9):
  spots    the strongest rotations within 15 km of where the tornado usually is (tornado-scans)
  debris   km2 of low correlation with echo within 3 km of the strongest rotation of 15 m/s or more within 7 km
  a        network A's picture, 5 x 72 x 72 bytes (tornado-ahead); w: network W's, 10 x 80 x 80, and the couplet (tornado-warned)
  the ten numbers of the whole storm (tornado-volume), from this volume and the ones 10 minutes back; wide: size of the lowest rotation
far (<day>-far.parquet): the lowest rotation in the other radars within 160 km (numbers 26 and 27), the first tilt only.

Velocity is unfolded without NOAA's own files, which don't exist before March 31, 2020: in the decoder by the app's `unfoldSweep` (tornado-scans,
UNFOLD.md), in level2.py by its own way, as the branches had it. A row counts from `end`, its last used ray, 15 s and 40 to calculate.
"""
import datetime as dt
import hashlib
import json
import os
import sys
import time
import types
import warnings
import zlib
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed

import numpy as np
import pandas as pd

import files as F

os.environ.setdefault("PATH1", os.path.join(F.HERE, "..", ".."))
sys.modules.setdefault("train", types.ModuleType("train"))
import importlib.util  # noqa: E402

import scan  # noqa: E402
import turn  # noqa: E402
import whole as W  # noqa: E402
import zero as Z  # noqa: E402

warnings.filterwarnings("ignore")


def other(name, *path):
    """Three branches have a read.py."""
    s = importlib.util.spec_from_file_location(name, os.path.join(F.HERE, "..", *path))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


A, PIC, SPOT = other("read_a", "tornado-ahead", "read.py"), other("read_w", "tornado-warned", "read.py"), other("read_place", "tornado-scans", "place_read.py")
KM, LOOK, BACK = 111.195, 0.0112, 1800
KEEP_S = 1300  # the ten numbers look back 10 minutes and use cuts up to 10 minutes older


class Clock:
    def __init__(self):
        self.s = {}

    def __call__(self, name, since):
        self.s[name] = self.s.get(name, 0) + time.time() - since
        return time.time()


def moved(r, t, there):
    """The storm's place at t by its row r; there: where its tornado usually is."""
    s = np.hypot(r.east, r.north)
    e, n = (r.east / s, r.north / s) if s > 1 else (0.0, 0.0)
    x, y = (W.RIGHT * n - W.BEHIND * e, -W.RIGHT * e - W.BEHIND * n) if there else (0.0, 0.0)
    d = (t - r.t) / 1000
    la = r.lat + (r.north * d + y) / KM
    return la, r.lon + (r.east * d + x) / (KM * np.cos(np.radians(r.lat)))


def nearest_site(d):
    far = scan.km(scan.SLAT[None], scan.SLON[None], d.lat.to_numpy()[:, None], d.lon.to_numpy()[:, None])
    return far


_v = {}


def volumes(s, a, b):
    out = {}
    q = dt.datetime.fromtimestamp(a, F.UTC).date()
    while q <= dt.datetime.fromtimestamp(b, F.UTC).date():
        if (s, q) not in _v:
            _v[s, q] = F.radar.volumes("K" + s if len(s) == 3 else s, q)
        out |= _v[s, q]
        q += dt.timedelta(1)
    return {k: v for k, v in sorted(out.items()) if a <= k <= b}


def plan(d, border, ex):
    """(site → [(start, key, [(row, deep)])], the same for the other radars)."""
    top = d.groupby("storm").p.transform("max")
    d = d[top >= min(LOOK, border)].reset_index(drop=True)  # all rows of those storms: the newest says where it is
    far = nearest_site(d)
    order = np.argsort(far, 1)[:, :6]
    seen = (d.p >= min(LOOK, border)).to_numpy()
    t0, t1 = d.t[seen].min() - BACK, d.t[seen].max() + 600
    sites = {int(s) for i in np.flatnonzero(seen) for s in order[i] if far[i, s] <= 160}
    list(ex.map(lambda s: volumes(scan.SITES[s], t0, t1), sites))
    vs = {s: volumes(scan.SITES[s], t0, t1) for s in sites}
    ks = {s: np.array(sorted(v), float) for s, v in vs.items()}
    near, more = {}, {}
    for storm, g in d.groupby("storm"):
        i, t = g.index.to_numpy(), g.t.to_numpy()
        use = np.full(len(i), -1)
        for n, r in enumerate(i):  # the nearest radar that was working then
            if not seen[r]:
                continue
            for s in order[r]:
                if far[r, s] <= 150 and s in ks and len(ks[s]) and np.abs(ks[s] - t[n]).min() <= 1200:
                    use[n] = s
                    break
        deep = g.p.to_numpy() >= border
        for s in {int(x) for x in use if x >= 0}:
            q, at = t[use == s], t[(use == s) & deep]
            for k in ks[s]:
                look = ((q >= k - scan.AFTER_S) & (q <= k + scan.SCAN_S)).any()
                far_in = ((at >= k + 60) & (at <= k + BACK)).any()
                if look or far_in:
                    n = max(np.searchsorted(t, k + 75, side="right") - 1, 0)
                    near.setdefault(s, {}).setdefault(int(k), []).append((int(i[n]), bool(far_in)))
        if deep.any():
            at = t[deep]
            for s in {int(x) for r in i[deep] for x in order[r] if far[r, x] <= 160 and x in ks}:
                own = t[(use == s) & deep]
                for k in ks[s]:
                    want = at[(at >= k + 60) & (at <= k + BACK)]
                    if len(np.setdiff1d(want, own)):
                        n = max(np.searchsorted(t, k + 75, side="right") - 1, 0)
                        more.setdefault(s, {}).setdefault(int(k), []).append(int(i[n]))
    return d, near, more, vs


def debris(x, az, range_m):
    """From the lowest tilt around the place: (rotation speed, km2 of correlation under 0.80 with 30 dBZ within 3 km of it)."""
    km = np.maximum((range_m - 30000) / 1000 + (np.arange(240) + 0.5) * 0.25, 0.5)
    a = np.radians((np.arange(120) + 0.5) * 0.5 - 30)[:, None]
    e, n = km * np.sin(a), km * np.cos(a) - range_m / 1000
    v = turn.three(np.where(np.nan_to_num(x[0], nan=-99) >= 5, x[2], np.nan))
    s = turn.slope(v, km)
    z = np.where((np.hypot(e, n) <= 7) & (km >= 5) & np.isfinite(s), s, -np.inf)
    i, j = np.unravel_index(z.argmax(), z.shape)
    if not z[i, j] > 0:
        return (0.0, 0.0) if np.isfinite(z[i, j]) else (np.nan, np.nan)
    w, by = max(int(round(3 / (km[j] * np.radians(0.5)))), 1), slice(max(j - 6, 0), j + 7)
    vrot = float(np.nanmax(v[i : i + w + 1, by]) - np.nanmin(v[max(i - w, 0) : i + 1, by])) / 2
    if not vrot >= 15:
        return vrot, 0.0
    ok = (np.hypot(e - e[i, j], n - n[i, j]) <= 3) & (x[0] >= 30) & (x[6] < 0.8) & (x[6] > 0.2)
    return vrot, float((0.25 * km * np.radians(0.5) * ok).sum())


def slim(cuts, d):
    """Only the gates the numbers can still ask for: within 24 km of a place that may lie 60 km from here by then. The phase only for the lowest tilts.
    Whole circles out to 460 km for storms beside the radar took a process to 4 GB."""
    for c in cuts:
        if c["el"] >= 0.75:
            c.pop("PHI", None), c.pop("PHI_r", None)
        for m in ("REF", "VEL", "ZDR", "RHO", "PHI"):
            if m in c:
                k = np.abs(c[m + "_r"] - d) <= W.K.HALF_KM + 60
                c[m], c[m + "_r"] = c[m][:, k].copy(), c[m + "_r"][k].copy()
    return cuts


def near_site(a):
    day, s, d, todo, zero, script = a
    c, out, bad, size, name = Clock(), [], [], 0, scan.SITES[s]
    dec, cuts = F.radar.Decoder(script), {}
    row = {i: r for i, r in zip(d.index, d.itertuples())}
    with ThreadPoolExecutor(3) as ex:
        get = lambda j: F.fetch(j[1], whole=any(deep for _, deep in j[2]))
        ahead = [ex.submit(get, j) for j in todo[:3]]
        for n, (k, key, cells) in enumerate(todo):
            t = time.time()
            try:
                v = ahead[n].result()
            except Exception as e:
                v = None
                bad.append(f"{key}: {type(e).__name__} {e}"[:120])
            ahead[n] = None
            if n + 3 < len(todo):
                ahead.append(ex.submit(get, todo[n + 3]))
            t = c("waiting for files", t)
            if v is None:
                continue
            size += v.size
            looks = {i: dict(day=day, storm=int(row[i].storm), site=name, start=k) for i, _ in cells}
            try:
                records = v.first()
                t = c("unpacking", t)
                ask, whose = [], []
                for i, deep in cells:
                    for there in (False, True)[: 1 + deep]:
                        az, far = scan.bearing(scan.SLAT[s], scan.SLON[s], *moved(row[i], k + 30, there))
                        ask.append((float(az), int(far * 1000)))
                        whose.append((i, there))
                info, x = dec(v.head, records, [None, None], ask, (), "app")
                if x is None and info.get("why") == "more" and not any(q for _, q in cells):  # the beginning wasn't enough
                    v = F.fetch(key) or v
                    size, records = size + v.size, v.first()
                    info, x = dec(v.head, records, [None, None], ask, (), "app")
                for last in (8, 99):  # an extra tilt below the usual ones, or more low scans first: the second tilt comes later
                    if x is None and info.get("why") == "more":
                        records = v.first(last)
                        info, x = dec(v.head, records, [None, None], ask, (), "app")
                t = c("decoder", t)
                if x is None:
                    raise ValueError(info.get("why"))
                end = scan.last_ray(records)
                for (i, there), (az, m), z in zip(whose, ask, x):
                    o = looks[i]
                    if not there:
                        o |= dict(end=end, az=az, km=m / 1000, turn=np.asarray(turn.turning(z, m), "<f2").tobytes())
                        t = c("turning", t)
                    else:
                        o["spots"] = json.dumps(SPOT.rotations(z, az, m))
                        o["b_vrot"], o["debris"] = debris(z, az, m)
                        t = c("spots, debris", t)
                        o["a"] = zlib.compress(A.square(z, az, m, row[i].east, row[i].north).tobytes(), 1)
                        t = c("picture A", t)
            except Exception as e:
                bad.append(f"{key} two tilts: {type(e).__name__} {e}"[:120])
                if dec.p.poll() is not None:
                    dec = F.radar.Decoder(script)
            deep = [i for i, q in cells if q]
            if deep:
                t = time.time()
                for i in deep:  # one by one: a storm without rays must not take the others with it
                    try:
                        r = row[i]
                        la, lo = moved(r, r.t, True)
                        q, pics = PIC.one({"site": name, "start": k, "cells": [[i, 0, r.t, la, lo, r.east, r.north]]}, v, lambda n: b"")
                        looks[i] |= dict(w=zlib.compress(pics[0][0].tobytes(), 1), w_end=q["end"][1], w_ahead=pics[0][1][0], w_right=pics[0][1][1], couplet=pics[0][2])
                    except Exception as e:
                        bad.append(f"{key} picture W: {type(e).__name__} {e}"[:120])
                t = c("picture W", t)
                try:
                    high = W.altitude(v)
                except Exception as e:  # a damaged header: the 0 C height is missing for this volume, the day goes on
                    high = np.nan
                    bad.append(f"{key} altitude: {type(e).__name__} {e}"[:120])
                for i in deep:
                    try:
                        r = row[i]
                        x0, y0 = W.xy(name, *moved(r, r.t, True))
                        u, w = r.east / 1000, r.north / 1000
                        px, py = x0 + u * (k + 150 - r.t), y0 + w * (k + 150 - r.t)
                        half = np.degrees(np.arcsin(min(0.99, W.K.HALF_KM / max(np.hypot(px, py), W.K.HALF_KM * 1.02))))
                        mine = cuts.setdefault(int(r.storm), {})
                        mine[k] = slim(W.L.volume(v, np.degrees(np.arctan2(px, py)) % 360, half + 15, top=20), float(np.hypot(px, py)))  # wide: the listed place may jump, and later pictures look back into this one
                        for old in [q for q in mine if q < k - KEEP_S]:
                            del mine[old]
                        t = c("cuts of the whole storm", t)
                        all_ = [q for g in mine.values() for q in g]
                        if not mine[k]:
                            continue
                        at = max(q["end"] for q in mine[k]) + W.CALC_S
                        z = zero.get((int(at // 3600), i), np.nan)
                        looks[i] |= {q: g for q, g in W.numbers(all_, at, x0 + u * (at - r.t), y0 + w * (at - r.t), u, w, z - high).items() if q in W.NAMES} | dict(whole_from=at)
                        t = c("the ten numbers", t)
                        low = next((q for q in mine[k] if "VEL" in q), None)
                        g = low and W.K.rotation(low, x0 + u * (low["t"] - r.t), y0 + w * (low["t"] - r.t), 7)
                        looks[i]["wide"] = g[0]["wide"] if g else np.nan
                        t = c("size", t)
                    except Exception as e:
                        bad.append(f"{key} whole storm: {type(e).__name__} {e}"[:120])
                for q in [q for q, g in cuts.items() if max(g, default=0) < k - KEEP_S]:
                    del cuts[q]
            out += looks.values()
    dec.close()
    return day, out, c.s, size, len(todo), bad


def far_site(a):
    day, s, d, todo = a
    c, out, bad, size, name = Clock(), [], [], 0, scan.SITES[s]
    row = {i: r for i, r in zip(d.index, d.itertuples())}
    with ThreadPoolExecutor(3) as ex:
        get = lambda j: F.fetch(j[1], whole=False, most=2_600_000)
        for (k, key, cells), v in zip(todo, ex.map(get, todo)):
            t = time.time()
            if v is None:
                continue
            size += v.size
            for i in cells:
                try:
                    r = row[i]
                    x0, y0 = W.xy(name, *moved(r, k + 30, True))
                    half = np.degrees(np.arcsin(min(0.99, W.K.HALF_KM / max(np.hypot(x0, y0), W.K.HALF_KM * 1.02))))
                    q = next((q for q in W.L.volume(v, np.degrees(np.arctan2(x0, y0)) % 360, half + 3, want=("REF", "VEL"), top=0.7) if "VEL" in q), None)
                    g = q and W.K.rotation(q, x0, y0, 7)
                    out.append(dict(day=day, storm=int(r.storm), site=name, start=k, end=q["end"] if q else np.nan, km=float(np.hypot(x0, y0)), vrot=g[0]["vrot"] if g else np.nan))
                except Exception as e:
                    bad.append(f"{key} other radar: {type(e).__name__} {e}"[:120])
            c("other radars", t)
    return day, out, c.s, size, len(todo), bad


def content(d):
    """One checksum for what stands in a table, whatever machine wrote it: numbers to 3 places, pictures and maps as they are, unpacked."""
    h = hashlib.sha256()
    for c in sorted(d.columns):
        h.update(c.encode())
        for x in d[c]:
            if isinstance(x, bytes):
                h.update(zlib.decompress(x) if c in ("a", "w") else np.nan_to_num(np.frombuffer(x, "<f2").astype(float), nan=-999).round(1).tobytes())
            else:
                h.update((f"{x + 0.0:.3f}" if isinstance(x, float) else str(x)).encode() + b";")
    return h.hexdigest()[:16]


def chances(first, day, d):
    """The first step's: on `teach` from the fold that hasn't learned from the day, elsewhere the mean of the five."""
    import lightgbm as lgb
    import rows as R
    import which_days as D

    if day in D.TEACH:
        p = np.load(f"{first}/chances/{day}.npy").astype(float)
        if len(p) != len(d):
            raise SystemExit(f"{day}: the chances don't belong to these rows")
        return p
    x = d[R.C].to_numpy(np.float32)
    return np.mean([lgb.Booster(model_file=f"{first}/first-fold{f}.txt").predict(x, num_threads=1) for f in range(5)], 0) if len(d) else np.zeros(0)


def melting(d, border):
    """0 C above the sea, by the hour, for the rows of storms above the border and half an hour before. {(hour, row): km}"""
    at, out = d[d.p >= border].groupby("storm").t.agg(["min", "max"]), {}
    q = d[d.storm.isin(at.index)]
    q = q[(q.t >= q.storm.map(at["min"]) - BACK - 900) & (q.t <= q.storm.map(at["max"]) + 900)]
    for h in sorted({int(x // 3600) + o for x in q.t for o in (-1, 0, 1)}):
        g = q[(q.t >= h * 3600 - 4500) & (q.t <= h * 3600 + 3700)]
        if len(g):
            for i, z in zip(g.index, Z.freezing(h * 3600, list(zip(g.lat, g.lon)))):
                out[h, i] = z
    return out


if __name__ == "__main__":
    import which_days as D

    folder, first, script, to, listed, *n = sys.argv[1:]
    n, what = int(n[0]) if n else 4, n[1] if len(n) > 1 else "all"
    os.makedirs(to, exist_ok=True)
    border = json.load(open(f"{first}/first.json"))["reading border"]
    with ProcessPoolExecutor(n) as pool, ThreadPoolExecutor(12) as ex:  # says so when a process is killed; Pool waits for ever
        for day in D.may_read(open(listed).read().split()):
            for kind in ("near", "far") if what == "all" else (what,):
                f = f"{to}/{day}{'-far' if kind == 'far' else ''}"
                if os.path.exists(f + ".json"):
                    continue
                a = time.time()
                d = pd.read_parquet(f"{folder}/{day}.parquet")
                if "p" not in d:  # pack.py has put it in already
                    d["p"] = chances(first, day, d)
                say = dict(day=day, storms=int(d.storm.nunique()), rows=len(d), above=int((d.p >= border).sum()))
                got, sec, size, count, bad = [], {}, 0, 0, []
                if (d.p >= LOOK).any():
                    q, near, more, vs = plan(d, border, ex)
                    todo = [(s, [(k, vs[s][k], c) for k, c in sorted(j.items())]) for s, j in (near if kind == "near" else more).items()]
                    b = time.time()
                    if kind == "near":
                        z = melting(q, border) if say["above"] else {}
                        say["melting level s"] = round(time.time() - b, 1)
                    say["to begin s"] = round(time.time() - a, 1)
                    jobs = []
                    for s, j in sorted(todo, key=lambda x: -sum(1 + 4 * len(c[2]) for c in x[1])):
                        mine = {(x if isinstance(x, int) else x[0]) for c in j for x in c[2]}
                        jobs.append((day, s, q.loc[sorted(mine)], j) + (({k: v for k, v in z.items() if k[1] in mine}, script) if kind == "near" else ()))
                    for _, o, c, b_, k, w in (x.result() for x in as_completed([pool.submit(near_site if kind == "near" else far_site, j) for j in jobs])):
                        got, size, count, bad = got + o, size + b_, count + k, bad + w
                        for x, y in c.items():
                            sec[x] = sec.get(x, 0) + y
                table = pd.DataFrame(got)
                if len(table):  # always in the same order, so that two machines can compare
                    table = table.sort_values(["storm", "site", "start"], kind="stable").reset_index(drop=True)
                table.to_parquet(f + ".part", compression="zstd")
                say["same if"] = content(table)
                os.rename(f + ".part", f + ".parquet")
                say |= {"volumes": count, "looks": len(got), "MB read": round(size / 1e6), "MB kept": round(os.path.getsize(f + ".parquet") / 1e6, 2), "seconds": round(time.time() - a, 1), "core seconds": {k: round(v, 1) for k, v in sec.items()}, "broken": len(bad), "why": bad[:5]}
                json.dump(say, open(f + ".json", "w"))
                print(json.dumps(say), flush=True)
