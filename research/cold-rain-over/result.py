"""The count (RULE.md): `result.py <data>`: what came within the hour after, for V, U and E wet already."""
import csv, json, os, re, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../cold-rain-lead"))
F = sys.argv[1]; sys.argv = [sys.argv[0], F]
from multiprocessing import Pool
import numpy as np, pandas as pd
import count, get
from count import far, share
MIN = pd.Timedelta(minutes=1); WX = re.compile(r"[+-]?(?:TS)?(?:SH|FZ)?(?:DZ|RA|SN|SG|PL|GR|GS|UP|IC)+(?:BR)?"); TS = re.compile(r"[+-]?TS[A-Z]*")
S = {f["id"]: f["geometry"]["coordinates"][:2] for f in json.load(open(f"{F}/stations.json"))["features"] if f["properties"].get("country") == "US" and len(f["id"]) == 3}
WARN = {k: get.shapes(F, k).rename(columns=dict(shape="shape_")) for k in ("TO", "SV", "FF", "SQ")}
def gust(body, rmk, at):
    """The strongest gusts it tells of, kt, with their time."""
    out = [(at, int(m[1])) for m in re.finditer(r"\b(?:\d{3}|VRB)\d{2,3}G(\d{2,3})KT", body)]
    for m in re.finditer(r"PK WND \d{3}(\d{2,3})/(\d{2})?(\d{2})\b", rmk):
        w = at.replace(minute=int(m[3])) if int(m[3]) < 60 else at
        if m[2]: w = w.replace(hour=int(m[2])) if int(m[2]) < 24 else w
        out.append((w - pd.Timedelta(hours=1) if w > at else w, int(m[1])))
    return out
def one(job):
    t, g = job; out = g.copy(); la, lo = g.la.to_numpy(), g.lo.to_numpy(); at = np.column_stack([la, lo]); n = len(g)
    later = {k: count.holds(w, t, at, 0, 60) for k, w in WARN.items()}; out["W"] = later["TO"] | later["SV"] | later["FF"]; out["Q"] = later["SQ"]
    flash, known = np.zeros(n, bool), np.ones(n, bool)
    for i in range(n):
        for k in (15, 30, 45, 60):
            p = f"{F}/glm/{t + k * MIN:%Y%m%d%H%M}-{'west' if lo[i] < -106 else 'east'}.npz"; z = np.load(p) if os.path.exists(p) else None
            if z is None or int(z["files"]) < 40: known[i] = False; continue
            f = z["f"]; flash[i] |= len(f) and (far(la[i], lo[i], f[:, 0], f[:, 1]) <= 16.1).any()
    R = {}
    for x in csv.DictReader(open(f"{F}/wind/{t:%Y%m%d%H%M}.csv")):
        body, _, rmk = x["metar"].partition(" RMK "); v = pd.Timestamp(x["valid"]); R.setdefault(x["station"], []).append((v, any(TS.fullmatch(q) for q in body.split()[2:]), gust(body, rmk, v), bool(re.search(r"\bAO2A?\b", rmk)) and "PWINO" not in rmk, any(WX.fullmatch(q) for q in body.split()[2:])))
    st = [s for s in R if s in S]; sla, slo = np.array([S[s][1] for s in st], float), np.array([S[s][0] for s in st], float)
    L = [(pd.Timestamp(q["properties"]["valid"]).tz_localize(None), q["properties"]["typetext"].upper(), *q["geometry"]["coordinates"][:2]) for q in json.load(open(f"{F}/lsr/{t:%Y%m%d%H%M}.json"))["features"] if q["geometry"]]
    thunder, hail, blow, wet, told = [np.zeros(n, bool) for _ in range(5)]; air = np.zeros(n, bool)
    for i in range(n):
        near = sorted((d, s) for d, s in zip(far(la[i], lo[i], sla, slo), st) if d <= 20) if st else []
        for d, s in near:
            if d <= 16.1: thunder[i] |= any(ts and t < v <= t + 60 * MIN for v, ts, *_ in R[s])
            G = [q for r in R[s] for q in r[2]]
            if any(k >= 35 and t < v <= t + 60 * MIN for v, k in G) and not any(k >= 35 and t - 60 * MIN <= v <= t for v, k in G): blow[i] = True
            if not told[i]:
                q = [r for r in R[s] if r[3] and t - 60 * MIN <= r[0] <= t]
                if q: told[i], air[i] = True, max(q)[4]
        for v, k, x, y in L:
            if t < v <= t + 60 * MIN and far(la[i], lo[i], y, x) <= 16.1: hail[i] |= "HAIL" in k; blow[i] |= k.startswith("TSTM WND")
    return out.assign(known=known, flash=flash, thunder=thunder, hail=hail, T=flash | thunder | hail, G=blow, told=told, air=air, station=[bool((far(a, b, sla, slo) <= 20).any()) if st else False for a, b in zip(la, lo)])
def less(D, y, days):
    """V less U, both drawn with the same days."""
    r = np.random.default_rng(1); k = r.integers(0, len(days), (1000, len(days)))
    def s(q): n = q.groupby("day").size().reindex(days, fill_value=0).to_numpy(float); a = q[y].groupby(q.day).sum().reindex(days, fill_value=0).to_numpy(float); return a, n
    (a, n), (b, m) = s(D[D.settled == "V"]), s(D[D.settled == "U"]); d = 100 * (a[k].sum(1) / np.maximum(1, n[k].sum(1)) - b[k].sum(1) / np.maximum(1, m[k].sum(1)))
    return f"{100 * (a.sum() / n.sum() - b.sum() / m.sum()):.2f} ({np.percentile(d, 2.5):.2f}-{np.percentile(d, 97.5):.2f})"
if __name__ == "__main__":
    A = pd.read_pickle(f"{F}/settled.pkl"); E = pd.read_pickle(f"{F}/e-wet.pkl")
    A = pd.concat([A[A.settled.isin(["V", "U"])], E[["t", "day", "la", "lo", "f", "eta"]].assign(settled="E")], ignore_index=True)
    with Pool(4) as p: D = pd.concat(p.map(one, list(A.groupby("t"))), ignore_index=True)
    D.to_pickle(f"{F}/result.pkl"); V = D[D.settled == "V"]; days = sorted(V.day.unique()); D = D[D.day.isin(days)]
    print("lightning of the hour after not known:", {k: int((~D[D.settled == k].known).sum()) for k in "VUE"}); K = D[D.known]
    for y, name in (("W", "tornado, thunderstorm or flash flood warning"), ("Q", "snow squall warning"), ("T", "thunder or hail"), ("G", "gust of 40 mph where there was none")):
        q = K if y == "T" else D; print(f"\n{name}, of 100:"); [print(f"  {k}: {share(q[q.settled == k], y, days)}") for k in "VUE"]; print("  V less U:", less(q, y, days))
    print("\nof T:", {k: {x: int(D[D.settled == k][x].sum()) for x in ("flash", "thunder", "hail")} for k in "VUE"})
    V = D[D.settled == "V"].copy(); V["eta"] = V.storms.map(lambda s: min(x[0] for x in s)); print("\nV: something falls at the nearest airport that tells:", share(V[V.told], "air", days)); print("G only where an airport is within 20 km:", {k: share(D[(D.settled == k) & D.station], "G", days) for k in "VU"})
    for n, q in (("up to 15 min", V[V.eta <= 15]), ("16 to 60 min", V[V.eta > 15]), ("under 36 F", V[V.f < 36]), ("36 to 50 F", V[V.f >= 36])): print(f"  V {n}: {len(q)} looks; T {share(q[q.known], 'T', days)}; W {share(q, 'W', days)}; Q {share(q, 'Q', days)}")
