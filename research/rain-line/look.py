"""RULE.md: `look.py <data> days` draws the warm days; `load` fetches what they need (as cold-rain-lead's get.py); `look.py <data> count <page3.mjs>` looks at every moment and counts."""
import json, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../cold-rain-lead"))
F, what, more = sys.argv[1], sys.argv[2], sys.argv[3:]; sys.argv = [sys.argv[0], F]
from multiprocessing import Pool
import numpy as np, pandas as pd
import count, get
from count import KM, share
P, WARM = count.P, f"{F}/warm.json"
def moments(): return [dict(t=m["t"], half="cold") for m in json.load(open(f"{F}/moments.json")) if m["part"] != "squall"] + json.load(open(WARM))
def look(m):
    t = pd.Timestamp(m["t"]); d = count.attr(t); said = []
    if len(d):
        with tempfile.TemporaryDirectory() as q:
            json.dump(dict(now=int(t.timestamp() * 1000), rows=d.assign(valid=d.valid.dt.strftime("%Y-%m-%dT%H:%M:%SZ")).to_dict("records"), places=P.tolist()), open(f"{q}/i", "w"), default=str)
            subprocess.run(["node", more[0], f"{q}/i", f"{q}/o"], check=True); said = json.load(open(f"{q}/o"))
    f = count.air(t, P); now = np.any([count.holds(w, t, P) for w in WARN.values()], axis=0); later = {k: count.holds(w, t, P, 0, 60) for k, w in WARN.items()}
    kind = np.full(len(P), "N", object); dbz, vil, eta = [np.full(len(P), np.nan) for _ in range(3)]
    for i, over, passing, st in said:
        if over or passing or not st: kind[i] = "-"; continue
        dbz[i], vil[i], eta[i] = max(s[2] for s in st), max(s[3] for s in st), min(s[0] for s in st); kind[i] = "O" if not all(s[1] for s in st) else "L" if dbz[i] < 45 else "S"
    kind[now] = "warned"; hot = f >= 50
    # Beside it: within 200 km of a place with L, on the same side of 50 °F.
    from scipy.spatial import cKDTree
    a = np.radians(P); x = 6371 * np.column_stack([np.cos(a[:, 0]) * np.cos(a[:, 1]), np.cos(a[:, 0]) * np.sin(a[:, 1]), np.sin(a[:, 0])])
    for h in (True, False):
        l = (kind == "L") & (hot == h); n = np.flatnonzero((kind == "N") & (hot == h))
        if l.any(): kind[n[cKDTree(x[l]).query(x[n])[0] <= 200]] = "B"
    W, Q = later["TO"] | later["SV"] | later["FF"], later["SQ"]; keep = np.isin(kind, ["L", "S", "O", "B"]) | ((W | Q) & (kind != "warned"))
    return pd.DataFrame(dict(day=m["t"][:10], t=t, half=m["half"], kind=kind, hot=hot, dbz=dbz, vil=vil, eta=eta, W=W, Q=Q))[keep]
def less(D, y, days):
    r = np.random.default_rng(1); k = r.integers(0, len(days), (1000, len(days)))
    def s(q): return q[y].groupby(q.day).sum().reindex(days, fill_value=0).to_numpy(float), q.groupby("day").size().reindex(days, fill_value=0).to_numpy(float)
    (a, n), (b, m) = s(D[D.kind == "L"]), s(D[D.kind == "B"]); d = 100 * (a[k].sum(1) / np.maximum(1, n[k].sum(1)) - b[k].sum(1) / np.maximum(1, m[k].sum(1)))
    return f"{100 * (a.sum() / n.sum() - b.sum() / m.sum()):.2f} ({np.percentile(d, 2.5):.2f}-{np.percentile(d, 97.5):.2f})"
if __name__ == "__main__":
    if what == "days":
        r, used = np.random.default_rng(20261233), get.earlier(); A = [d for y in (2020, 2021, 2022) for d in pd.date_range(f"{y}-04-01", f"{y}-10-31") if f"{d:%Y-%m-%d}" not in used]; out = []
        for k in sorted(r.choice(len(A), 120, replace=False)): out += [dict(t=f"{A[k] + pd.Timedelta(minutes=int(480 * j + r.integers(0, 480))):%Y-%m-%dT%H:%M}", half="warm") for j in range(3)]
        json.dump(out, open(WARM, "w")); print(len(A), "days to draw from;", len(out), "moments")
    if what == "load":
        M = json.load(open(WARM)); get.iem(F, M); get.many(get.hrrr, F, sorted({f"{pd.Timestamp(m['t']).round('h')}" for m in M})); print("load done")
    if what == "count":
        WARN = {k: get.shapes(F, k).rename(columns=dict(shape="shape_")) for k in ("TO", "SV", "FF", "SQ")}
        with Pool(4) as p: D = pd.concat(p.map(look, moments(), chunksize=4), ignore_index=True)
        D.to_pickle(f"{F}/rain-line.pkl")
        for hot in (True, False):
            q = D[D.hot == hot]; days = sorted(q.day[q.kind == "L"].unique()); q = q[q.day.isin(days)]; L = q[q.kind == "L"]; print(f"\n{'50 F AND ABOVE' if hot else 'UNDER 50 F'}: L {len(L)} looks on {len(days)} days")
            for y in ("W", "Q")[:1 if hot else 2]: print(f" {y}, of 100:"); [print(f"  {k}: {share(q[q.kind == k], y, days)}") for k in "LBSO"]; print("  L less B:", less(q, y, days))
            for n, g in (("cold days", L[L.half == "cold"]), ("warm days", L[L.half == "warm"]), ("under 40 dBZ", L[L.dbz < 40]), ("40 to 45 dBZ", L[L.dbz >= 40]), ("liquid under 5", L[L.vil < 5]), ("5 to 10", L[(L.vil >= 5) & (L.vil < 10)]), ("10 and more", L[L.vil >= 10]), ("up to 15 min", L[L.eta <= 15]), ("16 to 60 min", L[L.eta > 15])): print(f"  L, {n}: {share(g, 'W', days)}")
            for mo, g in L.groupby(L.t.dt.month): print(f"  L, month {mo}: {int(g.W.sum())} of {len(g)}")
            w = D[(D.hot == hot) & D.W]; print("  where the warnings began:", w.kind.value_counts().to_dict())
