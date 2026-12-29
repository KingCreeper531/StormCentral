"""The airports' word for "already raining or snowing" (RULE.md): `airports.py <folder> need` writes asos-needed.json, then `get.py <folder> asos`, then `airports.py <folder>`."""
import csv, json, re, sys
import numpy as np, pandas as pd
F = sys.argv[1]; what = sys.argv[2:] ; sys.argv = [sys.argv[0], F]
import count
WX = re.compile(r"[+-]?(?:TS)?(?:SH|FZ)?(?:DZ|RA|SN|SG|PL|GR|GS|UP|IC)+(?:BR)?")
D = pd.read_pickle(f"{F}/looks.pkl"); L = D[D.part == "lot"].reset_index(drop=True); E = L[L.kind == "E"]
r = np.random.default_rng(5); N = pd.concat([L.loc[r.choice(g.index[g.kind == "N"], min(int((g.kind == "E").sum()), int((g.kind == "N").sum()), 60), replace=False)] for _, g in L[L.t.isin(E.t)].groupby("t")])
Q = pd.concat([E, N]).reset_index(drop=True)
S = [(f["id"], *f["geometry"]["coordinates"][:2]) for f in json.load(open(f"{F}/stations.json"))["features"] if f["properties"].get("country") == "US" and len(f["id"]) == 3]
sid, lo, la = [s[0] for s in S], np.array([s[1] for s in S], float), np.array([s[2] for s in S], float)
near = [[sid[k] for k in np.argsort(d)[:5] if d[k] <= 20] for d in (count.far(a, b, la, lo) for a, b in zip(Q.la, Q.lo))]
if what:
    need = {}
    for d, ids in zip(Q.day, near): need.setdefault(d, set()).update(ids)
    json.dump({d: sorted(s) for d, s in need.items() if s}, open(f"{F}/asos-needed.json", "w")); print(len(need), "days,", sum(map(len, need.values())), "stations"); sys.exit()
R = {}
for d in Q.day.unique():
    try: rows = list(csv.DictReader(open(f"{F}/asos/{d}.csv")))
    except FileNotFoundError: continue
    for x in rows:
        body, _, rmk = x["metar"].partition(" RMK ")
        if not re.search(r"\bAO2A?\b", rmk) or "PWINO" in rmk: continue
        R.setdefault((d, x["station"]), []).append((pd.Timestamp(x["valid"]), any(WX.fullmatch(t) for t in body.split()[2:])))
def says(day, t, ids):
    for s in ids:
        q = [x for x in R.get((day, s), []) if t - pd.Timedelta(minutes=60) <= x[0] <= t]
        if q: return max(q)[1]
    return None
Q["air"] = [says(d, t, i) for d, t, i in zip(Q.day, Q.t, near)]; K = Q[Q.air.notna()].copy(); K["air"] = K.air.astype(bool); days = sorted(K.day.unique())
print("an airport within 20 km that tells:", len(K), "of", len(Q))
for k in ("E", "N"): print(f"  {k}: something falls there, of 100:", count.share(K[K.kind == k], "air", days))
B = K[(K.kind == "E") & K.dbz.notna()].copy(); B["wet"] = B.dbz >= 20; B["dry"] = B.dbz < 5
print("  E, where the airport says so, radar 20 dBZ over the place:", count.share(B[B.air], "wet", days)); print("  E, where the airport says so, nothing on radar (under 5):", count.share(B[B.air], "dry", days))
print("  E, where radar has 20 dBZ, the airport says so:", count.share(B[B.wet], "air", days))
