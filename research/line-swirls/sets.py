"""
The sets of the main run (PLAN.md): all swirls of a line about ten minutes before a tornado in it, and which one is the tornado's.

  python sets.py make <tornadoes.pkl> <lines folder> <out folder> [first] [last]
  python sets.py shift <tornadoes.pkl> <out folder of make> <eye.csv> <new folder> <minutes>      the same tornadoes, zero that much earlier
  python sets.py count <tornadoes.pkl> <out folder> [eye.csv [sets.parquet]]      the last: who stands against whom, without any sign

`make` writes what each swirl looked like at each tilt and scan into <n>.json. `count` only uses places, times and strengths.
"""
import json
import os
import pickle
import sys
import warnings
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd
from scipy import ndimage as ni

import level2 as L
import lines as N
import swirl as S
import truth
from days import day_of

warnings.filterwarnings("ignore", category=RuntimeWarning)
HERE = os.path.dirname(os.path.abspath(__file__))
EARLY, LATE, FAR, NEAR, STRONG, APART, SAME = 13 * 60, 8 * 60, 100, 15, 10.0, 5.0, 25.0


def line_at(z, x, y):
    """The line's echo (35 dBZ, gaps closed) that holds the place, as a mask."""
    m = ni.median_filter(np.nan_to_num(z, nan=-30), 3) >= 35
    m = ni.binary_closing(np.pad(m, 6), N.CLOSE)[6:-6, 6:-6]
    lab, _ = ni.label(m, np.ones((3, 3)))
    s = np.arange(-N.HALF, N.HALF + 1)
    X, Y = np.meshgrid(s, s)
    near = lab[(np.hypot(X - x, Y - y) <= 12) & (lab > 0)]
    if not len(near):
        return None
    return lab == np.bincount(near).argmax()


def whole(c, mask, x, y):
    """Places of all strong cyclonic shear along the line in one lowest cut, the strongest first, at least 5 km apart."""
    a0 = np.degrees(np.arctan2(x, y))
    d = (c["az"] - a0 + 180) % 360 - 180  # the seam lies opposite the tornado
    o = np.argsort(d)
    j = np.flatnonzero((c["VEL_r"] >= NEAR - 5) & (c["VEL_r"] <= FAR + SAME + 5))
    az, r = np.radians(a0 + d[o]), c["VEL_r"][j].astype(float)
    X, Y = r * np.sin(az)[:, None], r * np.cos(az)[:, None]
    i, k = np.rint(Y).astype(int) + N.HALF, np.rint(X).astype(int) + N.HALF
    on = mask[i, k]
    v = c["VEL"][np.ix_(o, j)].astype(np.float32)
    if "REF" in c:
        q = np.clip(np.rint((r - c["REF_r"][0]) / (c["REF_r"][1] - c["REF_r"][0])).astype(int), 0, len(c["REF_r"]) - 1)
        v = np.where(np.nan_to_num(c["REF"][np.ix_(o, q)], nan=-99) >= 5, v, np.nan)
    s = np.where(on, S.shear(np.where(ni.binary_dilation(on, iterations=12), L.dealias(v, c["nyq"]), np.nan).astype(float), az, r), np.nan)
    p = np.argwhere(np.nan_to_num(s) >= 0.0025)
    p = p[np.argsort(-s[p[:, 0], p[:, 1]])]
    out = []
    P = np.stack([X[p[:, 0], p[:, 1]], Y[p[:, 0], p[:, 1]]], 1)
    while len(P) and len(out) < 60:
        out.append(tuple(float(q) for q in P[0]))
        P = P[np.hypot(*(P - P[0]).T) >= APART]
    return out


def rain(c, x, y):
    """Specific differential phase near a place at a dual-pol cut: the level that the highest 5% of the echo within 5 km exceed."""
    if not all(k in c for k in ("PHI", "RHO", "REF")):
        return None
    r0, a0 = np.hypot(x, y), np.degrees(np.arctan2(x, y))
    d = (c["az"] - a0 + 180) % 360 - 180
    i = np.flatnonzero(np.abs(d) <= np.degrees(np.arcsin(min(0.95, 6 / r0))))
    j = np.flatnonzero(np.abs(c["PHI_r"] - r0) <= 9)
    if len(i) < 5 or len(j) < 30:
        return None
    i, r = i[np.argsort(d[i])], c["PHI_r"][j].astype(float)

    def at(k):
        q = np.clip(np.rint((r - c[k + "_r"][0]) / (c[k + "_r"][1] - c[k + "_r"][0])).astype(int), 0, len(c[k + "_r"]) - 1)
        return c[k][np.ix_(i, q)]

    ref, rho = at("REF"), at("RHO")
    p = np.where((rho >= 0.85) & (ref >= 20), at("PHI"), np.nan)
    p = p - 360 * np.round((p - np.nanmedian(p, 1, keepdims=True)) / 360)
    n, dr = 6, r[1] - r[0]
    w = np.lib.stride_tricks.sliding_window_view(np.pad(p, ((0, 0), (n, n)), constant_values=np.nan), 2 * n + 1, 1)
    t = np.where(np.isfinite(w), np.arange(-n, n + 1) * dr, np.nan)
    f = np.isfinite(w).sum(-1) >= 9
    tm, wm = np.nanmean(t, -1, keepdims=True), np.nanmean(w, -1, keepdims=True)
    kdp = np.where(f, np.nansum((t - tm) * (w - wm), -1) / np.nansum((t - tm) ** 2, -1) / 2, np.nan)
    az = np.radians(a0 + d[i])
    m = (np.hypot(r * np.sin(az)[:, None] - x, r * np.cos(az)[:, None] - y) <= 5) & (ref >= 30) & np.isfinite(kdp)
    return dict(kdp95=round(float(np.quantile(kdp[m], 0.95)), 3), n=int(m.sum()), ref95=round(float(np.quantile(ref[m], 0.95)), 1), t=c["t"]) if m.sum() >= 60 else None


def one(a):
    r, tor, out = a[:3]
    late, early = (60 * a[3] + k if len(a) > 3 else k for k in (LATE, EARLY))
    f = f"{out}/{r['n']:04d}.json"
    if os.path.exists(f):
        return
    T, site = r["t0"], r["site"]
    row = {k: r[k] for k in ("n", "id", "day", "t0", "ef", "site", "far", "x", "y")} | dict(why=None, swirls=[])
    vs = N.volumes(site, T - early - 14 * 60, T - late)
    V = []
    with ThreadPoolExecutor(1) as ex:
        todo = [(k, ex.submit(L.fetch, q)) for k, q in vs.items()]
        for k, q in todo:
            b = q.result()
            cuts = L.volume(b, 0, 180.1, want=("REF", "VEL"), top=0.75) if b else []
            V.append((k, b, [c for c in cuts if len(c["az"]) > 300]))
    low = sorted((c for *_, cs in V for c in cs if "VEL" in c and c["t"] <= T - late), key=lambda c: c["t"])
    ref = sorted((c for *_, cs in V for c in cs if "REF" in c and "VEL" not in c and c["t"] <= T - late), key=lambda c: c["t"]) or low
    if len(low) < 3 or low[-1]["t"] < T - early or len(ref) < 2:
        row["why"] = "too few scans"
        return json.dump(row, open(f, "w"))
    zero = low[-1]
    b = ref[-1]
    a_ = min(ref[:-1], key=lambda c: abs(b["t"] - c["t"] - 600))
    u, v = S.drift(a_, b, b["t"] - a_["t"], r["x"], r["y"])
    x, y = r["x"] + u * (zero["t"] - T), r["y"] + v * (zero["t"] - T)
    row |= dict(zero=zero["t"], u=u, v=v, zx=x, zy=y)
    row["again"] = again(row, tor)
    if row["again"]:
        row["why"] = "swirl had a tornado before"
        return json.dump(row, open(f, "w"))
    mask = line_at(ni.shift(N.grid(b), (v * (zero["t"] - b["t"]), u * (zero["t"] - b["t"])), order=0, cval=np.nan), x, y)
    if mask is None:
        row["why"] = "no line there yet"
        return json.dump(row, open(f, "w"))
    wide = ni.binary_dilation(mask, N.CLOSE)
    # The front of the line: echo with none 6 km further ahead.
    sp = max(np.hypot(u, v), 1e-6)
    front = np.argwhere(mask & ~(ni.shift(mask.astype(float), (-6 * v / sp, -6 * u / sp), order=0) > 0.5)) - N.HALF
    last = [(k, b) for k, b, cs in V if b and cs]
    tilts, dual = None, None
    for k, q in reversed(last):
        cuts = L.volume(q, 0, 180.1, want=("REF", "VEL"), top=16)
        if cuts and max(c["t"] for c in cuts) <= zero["t"] + 90 and max(c["el"] for c in cuts) > 4:
            seen, tilts = set(), []
            for c in cuts:
                e = round(c["el"], 1)
                if "VEL" in c and e not in seen and len(c["az"]) > 200:
                    seen.add(e)
                    tilts.append(c)
            break
    for k, q in reversed(last):
        cs = [c for c in L.volume(q, 0, 180.1, want=("REF", "PHI", "RHO"), top=0.75) if "PHI" in c and c["t"] <= zero["t"] + 60]
        if cs:
            dual = cs[-1]
            break
    others = [(N.xy(site, q["lat"], q["lon"]), q) for q in tor if q["id"] != r["id"]]
    for px, py in whole(zero, wide, x, y):
        c = S.look(zero, px, py, 2.0)
        if c["vrot"] is None or c["vrot"] < STRONG - 2:
            continue
        s = dict(x=c["x"], y=c["y"], far=round(float(np.hypot(c["x"], c["y"])), 1), off=round(float(np.hypot(c["x"] - x, c["y"] - y)), 2))
        s["scans"] = [S.look(q, c["x"] + u * (q["t"] - zero["t"]), c["y"] + v * (q["t"] - zero["t"]), 3.0) for q in low[-9:-1]] + [c]
        d = [float(np.hypot(a[0] + u * (zero["t"] - q["t0"]) - c["x"], a[1] + v * (zero["t"] - q["t0"]) - c["y"])) for a, q in others if zero["t"] - 2700 <= q["t0"] <= zero["t"] + 3600]
        s["other_tornado_km"] = round(min(d), 1) if d else None
        s["tilts"] = [S.look(q, c["x"] + u * (q["t"] - zero["t"]), c["y"] + v * (q["t"] - zero["t"]), 4.0) for q in tilts or [] if L.height(np.hypot(c["x"], c["y"]), q["el"]) <= 9]
        s["rain"] = rain(dual, c["x"] + u * (dual["t"] - zero["t"]), c["y"] + v * (dual["t"] - zero["t"])) if dual else None
        p = front[np.hypot(front[:, 1] - c["x"], front[:, 0] - c["y"]) <= 15].astype(float)
        if len(p) >= 12:
            w, e = np.linalg.eigh(np.cov(p.T))
            s["front"] = [round(float(e[1, 1]), 4), round(float(e[0, 1]), 4), round(float(np.sqrt(w[0] / w[1])), 3)]  # along it: east, north; how bent
            s["ahead"] = round(float((c["x"] * u + c["y"] * v - (p[:, 1] * u + p[:, 0] * v).mean()) / sp), 2)
        row["swirls"].append(s)
    json.dump(row, open(f + ".part", "w"))
    os.rename(f + ".part", f)


def safe(a):
    try:
        one(a)
    except Exception as e:
        print(a[0]["n"], type(e).__name__, e, flush=True)


def strong(s, zero):
    """A swirl by PLAN.md: 10 m/s or more at zero and again in at least one of the two lowest scans before."""
    v = [c["vrot"] or 0 for c in s["scans"]]
    return v[-1] >= STRONG and max(v[-3:-1], default=0) >= STRONG


def apart(q):
    """The strongest within 6 km of itself, as the tornado's swirl is picked."""
    out = []
    for s in sorted(q, key=lambda s: -s["scans"][-1]["vrot"]):
        if all(np.hypot(s["x"] - p["x"], s["y"] - p["y"]) >= 6 for p in out):
            out.append(s)
    return out


def sets(folder, eye=None):
    """[(row, tornado's swirl, [others])]"""
    out, why = [], {}
    for g in sorted(os.listdir(folder)):
        if not g.endswith(".json"):
            continue
        r = json.load(open(f"{folder}/{g}"))
        if eye is not None and eye.get(r["n"]) != "line":
            continue
        w = r["why"]
        if not w:
            q = [s for s in r["swirls"] if strong(s, r["zero"])]
            own = max((s for s in q if s["off"] <= 6 and NEAR <= s["far"] <= FAR), key=lambda s: s["scans"][-1]["vrot"], default=None)
            if r.get("again"):
                w = "swirl had a tornado before"
            elif own is None:
                w = "no swirl at zero"
            else:
                ot = [s for s in q if s["off"] >= 20 and (s["other_tornado_km"] or 99) >= 20 and abs(s["far"] - own["far"]) <= SAME and s["far"] >= NEAR]
                ot = apart(ot)
                w = "a set" if ot else "no other swirl"
                if ot:
                    out.append((r, own, ot))
        why[w] = why.get(w, 0) + 1
    return out, why


def again(r, tor):
    """A tornado of the same swirl in the hour before?"""
    for q in tor:
        if q["id"] != r["id"] and r["t0"] - 3600 <= q["t0"] < r["t0"]:
            x, y = N.xy(r["site"], q["pieces"][-1][4], q["pieces"][-1][5])
            m = min(q["t1"], r["t0"])
            if np.hypot(x + r["u"] * (r["t0"] - m) - r["x"], y + r["v"] * (r["t0"] - m) - r["y"]) <= 10:
                return True
    return False


if __name__ == "__main__":
    tor = pickle.load(open(sys.argv[2], "rb"))
    t = np.array([q["t0"] for q in tor])
    if sys.argv[1] == "make":
        src, out = sys.argv[3:5]
        a, b = (int(x) for x in sys.argv[5:7]) if len(sys.argv) > 6 else (0, 10**9)
        os.makedirs(out, exist_ok=True)
        rows = [json.load(open(f"{src}/{g}")) for g in sorted(os.listdir(src)) if g.endswith(".json")]
        rows = [r for r in rows if r["line"] and NEAR <= r["far"] <= FAR and a <= r["n"] < b]
        rows.sort(key=lambda r: r["n"])
        with Pool(4) as p:
            list(p.imap_unordered(safe, [(r, [tor[i] for i in np.flatnonzero(np.abs(t - r["t0"]) < 9000)], out) for r in rows], chunksize=1))
    elif sys.argv[1] == "shift":
        src, eye, out, m = sys.argv[3], sys.argv[4], sys.argv[5], int(sys.argv[6])
        os.makedirs(out, exist_ok=True)
        rows = [r for r, *_ in sets(src, dict(zip(*pd.read_csv(eye)[["n", "eye"]].values.T)))[0]]
        with Pool(4) as p:
            list(p.imap_unordered(safe, [(r, [tor[i] for i in np.flatnonzero(np.abs(t - r["t0"]) < 9000)], out, m) for r in rows], chunksize=1))
    else:
        folder = sys.argv[3]
        eye = dict(zip(*pd.read_csv(sys.argv[4])[["n", "eye"]].values.T)) if len(sys.argv) > 4 else None
        for g in os.listdir(folder):
            if g.endswith(".json"):
                r = json.load(open(f"{folder}/{g}"))
                if "again" not in r and "u" in r:
                    r["again"] = again(r, [tor[i] for i in np.flatnonzero(np.abs(t - r["t0"]) < 9000)])
                    json.dump(r, open(f"{folder}/{g}", "w"))
        q, why = sets(folder, eye)
        n = [len(o) for *_, o in q]
        print(why, "| sets", len(q), "days", len({r["day"] for r, *_ in q}), "| others in a set: middle", np.median(n) if n else None, "mean", round(float(np.mean(n)), 1) if n else None, "| different line hours", len({(r["site"], r["zero"] // 3600) for r, *_ in q}))
        if len(sys.argv) > 5:
            spell = {d: k for k, line in enumerate(open(f"{HERE}/open-spells.txt")) for d in line.split()}
            pd.DataFrame([dict(set=r["n"], spell=spell[r["day"]], name=f"{r['n']}-{k}", tor=k == 0) for r, own, ot in q for k in range(1 + len(ot))]).to_parquet(sys.argv[5])
