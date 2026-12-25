"""What an update an hour older costs (3.5 hours old instead of 2.5, both over a whole run 5.5 hours old), on the 41 choice days: how much larger the average miss gets, with 90 % ranges by day. Run after score.py for both."""
import pandas as pd, numpy as np
a = pd.read_pickle("scored-proof_1_first_mix-choD.pkl"); b = pd.read_pickle("scored-proof_1_first_mix-choE.pkl"); rng = np.random.default_rng(5)
def r(iss, g):
    x = pd.DataFrame(dict(i=iss, d=g)).dropna().groupby("i").d.agg(["sum", "count"]); n = len(x)
    W = np.stack([np.bincount(rng.integers(0, n, n), minlength=n) for _ in range(2000)]); v = (W @ x["sum"].values) / (W @ x["count"].values)
    return f'{x["sum"].sum() / x["count"].sum():+.3f} ({np.percentile(v, 5):+.3f} to {np.percentile(v, 95):+.3f})'
for nm, o, c, u in (("high", "ohi", "own_hi", "°F"), ("low", "olo", "own_lo", "°F"), ("gust", "ogx", "own_gx", "mph")):
    for k in (0, 1, 2):
        m = (a.k == k) & ((a.k > 0) | a.am)
        if nm == "low" and k == 0: continue
        print(f"{nm}, day {k}, {u}:", r(a.issue[m], (abs(b[c] - b[o]) - abs(a[c] - a[o]))[m]))
h, g = pd.read_pickle("hours-proof_1_first_mix-choD.pkl"), pd.read_pickle("hours-proof_1_first_mix-choE.pkl")
for v, u in (("temp", "°F"), ("wind", "mph")):
    for j, l in enumerate(("0-6", "6-24", "24-48")):
        x, y = h[(h["var"] == v) & (h.lead == j)], g[(g["var"] == v) & (g.lead == j)]
        print(f"{v}, {l} hours ahead, {u}:", f"{y.own.sum() / y.own_n.sum() - x.own.sum() / x.own_n.sum():+.3f}")
