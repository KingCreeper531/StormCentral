"""
Turns what the volumes and the surroundings show into one number per storm and sign, and compares pairs.

  signs(folder with follow.py's files, list of around.py's tables, storms) → one row per storm
  compare(table, pairs, columns) → per sign the mean difference within pairs, its range from redrawing whole days, and so on
"""
import json
import os

import numpy as np
import pandas as pd

BINS = [(-60, -45), (-45, -30), (-30, -20), (-20, -10), (-10, 1)]


def med(a):
    a = np.asarray([x for x in a if x is not None and np.isfinite(x)], float)
    return float(np.median(a)) if len(a) else np.nan


def one(rows, s):
    """All signs of a storm from its volumes. s: its row (u, v in m/s; h_*: HRRR). Leads in minutes before the moment, negative."""
    t0 = s["t"]
    low = [dict(r, lead=(r["t"] - t0) / 60) for q in rows for r in (q.get("low") or [])]
    til = [dict(r, lead=(r["t"] - t0) / 60) for q in rows for r in (q.get("tilts") or [])]
    rain = [dict(q["rain"], lead=q["lead"]) for q in rows if q.get("rain")]
    col = [(q["lead"], max(c[1] for c in q["columns"])) for q in rows if q.get("columns")]
    IN = lambda L, a, b: [r for r in L if a <= r["lead"] < b]
    o = {}
    g = lambda L, k: med([r.get(k) for r in L])
    # Rotation at the lowest tilt, in steps of time.
    for a, b in BINS:
        w = f"{-a}"
        o[f"vrot_{w}"], o[f"az_{w}"], o[f"wide_{w}"] = (g(IN(low, a, b), k) for k in ("vrot", "az", "wide"))
        mid = [r for r in IN(til, a, b) if 3 <= r["h"] <= 6]
        o[f"mid_{w}"], o[f"midaz_{w}"] = g(mid, "vrot"), g(mid, "az")
        o[f"tilt_{w}"] = med([np.hypot(r["dx"], r["dy"]) for r in IN(til, a, b) if 2.5 <= r["h"] <= 5 and r["az"] >= 0.002])
        c = IN(rain, a, b)
        o[f"cross_{w}"] = med([-r["sep"] * np.sin(np.radians(r["sep_turn"])) for r in c if "sep" in r])
        o[f"sep_{w}"], o[f"kdp_{w}"], o[f"a50_{w}"], o[f"a40_{w}"], o[f"zdr_{w}"] = (g(c, k) for k in ("sep", "kdp_area", "area50", "area40", "zdr90"))
        o[f"col_{w}"] = med([v for l, v in col if a <= l < b])
    # Change over the last half hour: slope of a line through every low scan, per 10 minutes.
    for k, scale in (("vrot", 1), ("az", 1000)):
        p = [(r["lead"], r[k] * scale) for r in IN(low, -32, 1) if r[k] is not None and np.isfinite(r[k])]
        o[f"rise_{k}"] = float(np.polyfit(*zip(*p), 1)[0] * 10) if len(p) >= 5 and min(x[0] for x in p) < -18 else np.nan
    L15 = lambda L: IN(L, -16, 1)
    o["mid"] = g([r for r in L15(til) if 3 <= r["h"] <= 6], "vrot")
    o["deep"] = med([max([r["h"] for r in L15(til) if r["vrot"] is not None and r["vrot"] >= 10 and abs(r["lead"] - l) < 4] or [0]) for l in (-12, -6, 0)])
    o["wide"] = g(L15(low), "wide")
    o["tilt"] = med([np.hypot(r["dx"], r["dy"]) for r in L15(til) if 2.5 <= r["h"] <= 5 and r["az"] >= 0.002])
    r = L15(rain)
    o["cross"] = med([-q["sep"] * np.sin(np.radians(q["sep_turn"])) for q in r if "sep" in q])
    o["sep"], o["kdp"], o["a50"], o["a40"], o["zdr90"], o["zdr50"] = (g(r, k) for k in ("sep", "kdp_area", "area50", "area40", "zdr90", "zdr50"))
    o["col"] = med([v for l, v in col if l >= -16])
    # Own motion: a line through the rotation's places of the last half hour, only where there is rotation (elsewhere the
    # search just goes on with the storm list's motion).
    p = np.array([(q["t"] - t0, q["x"], q["y"]) for q in IN(low, -32, 1) if q["az"] >= 0.003], float).reshape(-1, 3)
    if len(p) >= 4 and np.ptp(p[:, 0]) >= 720:
        mu, mv = (np.polyfit(p[:, 0], p[:, i], 1)[0] * 1000 for i in (1, 2))
        o["speed"] = float(np.hypot(mu, mv))
        if np.isfinite(s.get("h_mu", np.nan)):
            sp = max(np.hypot(s["h_shu"], s["h_shv"]), 1e-3)
            du, dv = mu - s["h_mu"], mv - s["h_mv"]
            o["right"] = float((du * s["h_shv"] - dv * s["h_shu"]) / sp)  # to the right of the shear
    o["scans"] = len({round(r["t"]) for r in low})
    o["found60"] = min([r["lead"] for r in low] or [0])
    # Lightning: the last 10 minutes against 20 to 40 minutes before, on a log scale so that a doubling counts the same everywhere.
    if "g_10" in s:
        o["flash"] = float(np.log2((s["g_10"] + 1) / (np.mean([s["g_40"], s["g_30"]]) + 1)))
        o["flash_now"] = float(np.log2(s["g_10"] + 1))
    return o


def table(folder, storms, extra=()):
    s = storms.drop_duplicates("name")
    for e in extra:
        s = s.merge(pd.read_parquet(e), on="name", how="left")
    out = []
    for r in s.to_dict("records"):
        f = f"{folder}/{r['name']}.json"
        rows = json.load(open(f)) if os.path.exists(f) else []
        out.append(r | (one(rows, r) if rows and "why" not in rows[0] else {}))
    return pd.DataFrame(out).set_index("name")


def paired(T, pairs, c):
    a, b = T[c].reindex(pairs.tor).to_numpy(float), T[c].reindex(pairs.twin).to_numpy(float)
    return a - b


def compare(T, pairs, cols, draws=4000, seed=1):
    """cols: name → +1 or -1, the direction said before. d: mean difference in standard deviations of the twins, in that direction."""
    rnd = np.random.default_rng(seed)
    days, who = np.unique(pairs.day, return_inverse=True)
    W = rnd.multinomial(len(days), np.full(len(days), 1 / len(days)), draws)[:, who]  # how often each pair is drawn
    F = rnd.choice([-1, 1], (draws, len(days)))[:, who]
    rows = []
    for c, way in cols.items():
        D = way * paired(T, pairs, c)
        ok = np.isfinite(D)
        if ok.sum() < 20:
            rows.append(dict(sign=c, pairs=int(ok.sum())))
            continue
        sd = np.nanstd(np.r_[T[c].reindex(pairs.tor), T[c].reindex(pairs.twin)].astype(float))
        z, w, f = D[ok] / sd, W[:, ok], F[:, ok]
        m = (w * z).sum(1) / np.maximum(w.sum(1), 1)
        won = (z > 0) + 0.5 * (z == 0)
        q = (w * won).sum(1) / np.maximum(w.sum(1), 1)
        p = (np.abs((f * z).mean(1)) >= abs(z.mean()) - 1e-12).mean()
        rows.append(dict(sign=c, pairs=int(ok.sum()), days=len(set(pairs.day[ok])), tor=float(np.nanmean(T[c].reindex(pairs.tor)[ok])), twin=float(np.nanmean(T[c].reindex(pairs.twin)[ok])), d=z.mean(), lo=np.quantile(m, 0.05), hi=np.quantile(m, 0.95), won=100 * won.mean(), won_lo=100 * np.quantile(q, 0.05), won_hi=100 * np.quantile(q, 0.95), p=max(p, 1 / draws)))
    return pd.DataFrame(rows)
