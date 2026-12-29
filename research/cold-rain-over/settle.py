"""Second pass (RULE.md): lightning before and the freezing level settle who is V, U or X; then what the hour after needs. `settle.py <data>`: writes settled.pkl, after-needed.json, wind-needed.json."""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../cold-rain-lead"))
F = sys.argv[1]; sys.argv = [sys.argv[0], F]
import eccodes as e, numpy as np, pandas as pd
from scipy.spatial import cKDTree
import count
from count import KM, far
A = pd.concat([pd.read_pickle(f"{F}/over.pkl").assign(first=True), pd.read_pickle(f"{F}/more.pkl").assign(first=False)], ignore_index=True); A = A[A.t.isin(A.t[A.case == "V"])].reset_index(drop=True); A["west"] = A.lo < -106
tree = None
def ground(t, la, lo):
    """How high above the ground 0 °C lies, m; nan where HRRR has none."""
    global tree; v = []
    with open(f"{F}/level/{t.round('h'):%Y%m%d%H}.grib2", "rb") as f:
        for _ in range(2):
            g = e.codes_grib_new_from_file(f); e.codes_set(g, "missingValue", 9e9)
            if tree is None: a, o = e.codes_get_array(g, "latitudes"), e.codes_get_array(g, "longitudes"); o = np.where(o > 180, o - 360, o); tree = cKDTree(np.column_stack([a * KM, o * KM * .78]))
            v.append(e.codes_get_values(g)); e.codes_release(g)
    i = tree.query(np.column_stack([la * KM, lo * KM * .78]))[1]; z = np.where(v[0][i] > 1e9, np.nan, v[0][i]); return np.maximum(0, z - v[1][i])
def lit(t, west, la, lo, km):
    """Whether one of these spots had a flash that near in the 15 minutes before t; None: not known."""
    p = f"{F}/glm/{t:%Y%m%d%H%M}-{'west' if west else 'east'}.npz"
    if not os.path.exists(p): return None
    z = np.load(p)
    if int(z["files"]) < 40: return None
    f = z["f"]; return bool(len(f)) and any((far(a, b, f[:, 0], f[:, 1]) <= km).any() for a, b in zip(la, lo))
case = A.case.to_numpy(object)
for t, g in A[A.case != "X"].groupby("t"):
    h = ground(t, g.la.to_numpy(), g.lo.to_numpy())
    for k, i in enumerate(g.index):
        r = A.loc[i]
        if not h[k] < 8000 * .3048: case[i] = "X"; continue
        s = lit(t, r.west, [r.la], [r.lo], 16.1)
        if s is None: case[i] = "?"; continue
        if s: case[i] = "X"; continue
        if r.case == "V":
            c = [q for x in r.storms for q in x[2]]; s = [lit(t, w, [q[0] for q in c if (q[1] < -106) == w], [q[1] for q in c if (q[1] < -106) == w], 32.2) for w in {q[1] < -106 for q in c}]
            case[i] = "?" if None in s else "X" if any(s) else "V"
A["settled"] = case; A = A[A.t.isin(A.t[A.settled == "V"])].reset_index(drop=True); A.to_pickle(f"{F}/settled.pkl")
print("settled:", A.settled.value_counts().to_dict()); V = A[A.settled == "V"]; print("V:", len(V), "looks,", V.t.nunique(), "moments,", V.day.nunique(), "days")
E = pd.read_pickle(f"{F}/looks.pkl"); E = E[(E.part != "squall") & (E.kind == "E") & (E.dbz >= 20) & E.t.isin(V.t)]; E.to_pickle(f"{F}/e-wet.pkl"); print("E, wet already, at the same moments:", len(E))
C = pd.concat([A[A.settled.isin(["V", "U"])][["t", "la", "lo"]], E[["t", "la", "lo"]]])
json.dump(sorted({(f"{t}", bool(o < -106)) for t, o in zip(C.t, C.lo)}), open(f"{F}/after-needed.json", "w"))
S = [(f["id"], *f["geometry"]["coordinates"][:2]) for f in json.load(open(f"{F}/stations.json"))["features"] if f["properties"].get("country") == "US" and len(f["id"]) == 3]
sid, lo, la = [s[0] for s in S], np.array([s[1] for s in S], float), np.array([s[2] for s in S], float); need = {}
for t, a, b in zip(C.t, C.la, C.lo): d = far(a, b, la, lo); need.setdefault(f"{t}", set()).update(sid[k] for k in np.argsort(d)[:3] if d[k] <= 20)
json.dump({t: sorted(s) for t, s in need.items() if s}, open(f"{F}/wind-needed.json", "w")); print(len(need), "moments for the airports,", sum(map(len, need.values())), "stations")
