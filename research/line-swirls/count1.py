"""
The numbers of step 1: tornado places against other places on the same line.

  python count1.py <swirl folder> <tornadoes.pkl> > step1.json      prints a table to stderr
"""
import datetime as dt
import glob
import json
import pickle
import sys

import numpy as np

import lines as N

LEADS = [(-60, -300), (-300, -600), (-600, -900), (-900, -1200), (-1500, -1800)]  # the window, latest scan in it


def last(s, T, hi, lo=-1e9):
    q = [c for c in s["scans"] if T + lo < c["t"] <= T + hi]
    return q[-1] if q else None


def yes(c, v):
    return c is not None and c["vrot"] is not None and c["vrot"] >= v


def ranged(D, make, draws=4000, seed=1):
    """Share for the tornadoes and for the fakes, and the excess, with 95% ranges from redrawing whole days."""
    k = {d: i for i, d in enumerate(dict.fromkeys(r["day"] for r in D))}
    S = np.zeros((len(k), 4))  # hits, tornadoes, mean hits of the fakes, tornadoes that have fakes
    for r in D:
        t, f = make(r)
        S[k[r["day"]]] += (t, 1, np.mean(f) if f else 0, bool(f))
    W = np.random.default_rng(seed).multinomial(len(k), np.full(len(k), 1 / len(k)), draws) if len(k) else np.zeros((1, 0))

    def three(q):
        a, b = q[..., 0] / q[..., 1], q[..., 2] / q[..., 3]
        return dict(tornado=a, fake=b, excess=(a - b) / (1 - b))

    with np.errstate(all="ignore"):
        v, w = three(S.sum(0)), three(W @ S)
        return {q: dict(is_=round(float(v[q]), 3), lo=round(float(np.nanquantile(w[q], 0.025)), 3), hi=round(float(np.nanquantile(w[q], 0.975)), 3)) for q in v}


def earlier(r, tor):
    """Did the same swirl, as far as the line's motion tells, already have a tornado in the hour before?"""
    if "u" not in r:
        return False
    for q in tor:
        if q["id"] != r["id"] and r["t0"] - 3600 <= q["t0"] < r["t0"]:
            x, y = N.xy(r["site"], q["pieces"][-1][4], q["pieces"][-1][5])
            m = min(q["t1"], r["t0"])
            if np.hypot(x + r["u"] * (r["t0"] - m) - r["x"], y + r["v"] * (r["t0"] - m) - r["y"]) <= 10:
                return True
    return False


def main(folder, pkl):
    every = pickle.load(open(pkl, "rb"))
    D = [json.load(open(f)) for f in sorted(glob.glob(f"{folder}/*.json"))]
    out = dict(tornadoes=len(D), days=len({r["day"] for r in D}), no_scans=[r["n"] for r in D if "spots" not in r])
    for r in D:
        r.setdefault("spots", [dict(tor=True, scans=[])])
    groups = {"all": D}
    for a, b in ((0, 50), (50, 100), (100, 150), (150, 231)):
        groups[f"{a}-{b} km"] = [r for r in D if a <= r["far"] < b]
    # Night: the sun is down, roughly, by local solar time 19 to 7.
    sun = lambda r: (dt.datetime.fromtimestamp(r["t0"], dt.timezone.utc).hour + N.RADARS[r["site"]][1] / 15) % 24
    groups["night (19-7 solar)"] = [r for r in D if not 7 <= sun(r) < 19]
    groups["day"] = [r for r in D if 7 <= sun(r) < 19]
    groups["EF0-1"], groups["EF2+"] = [r for r in D if 0 <= r["ef"] <= 1], [r for r in D if r["ef"] >= 2]

    first = [r for r in D if not earlier(r, every)]
    groups["no earlier tornado of this swirl"] = first
    groups["the same, up to 100 km"] = [r for r in first if r["far"] <= 100]

    def table(name, make):
        print(f"\n{name}", file=sys.stderr)
        out[name] = {}
        for g, R in groups.items():
            e = ranged(R, make)
            out[name][g] = dict(n=len(R), days=len({r["day"] for r in R}), **e)
            print(f"  {g:34s} {len(R):4d}  " + "  ".join(f"{k} {100*v['is_']:.0f}% ({100*v['lo']:.0f}-{100*v['hi']:.0f})" for k, v in e.items()), file=sys.stderr)

    for V in (10, 15):
        table(f"last lowest scan at least 1 min before, {V} m/s", lambda r: (yes(last(r["spots"][0], r["t0"], -60), V), [yes(last(s, r["t0"], -60), V) for s in r["spots"][1:]]))

    def two(s, T, V):
        q = [c for c in s["scans"] if c["t"] <= T - 60][-2:]
        return len(q) == 2 and all(yes(c, V) for c in q) and np.hypot(q[0]["x"] - q[1]["x"], q[0]["y"] - q[1]["y"]) <= 1.5 + 0.045 * (q[1]["t"] - q[0]["t"])

    table("two scans in a row, 10 m/s", lambda r: (two(r["spots"][0], r["t0"], 10), [two(s, r["t0"], 10) for s in r["spots"][1:]]))
    names = {}
    for hi in range(-1800, 601, 300):
        k = f"{hi // 60:+d} min"
        for V in (10, 15):
            f = ranged(D, lambda r: (yes(last(r["spots"][0], r["t0"], hi, hi - 420), V), [yes(last(s, r["t0"], hi, hi - 420), V) for s in r["spots"][1:]]))
            names[f"{k}, {V}"] = f
        print(k, *(f"| {V} m/s: tornado {100*names[f'{k}, {V}']['tornado']['is_']:.0f}% fake {100*names[f'{k}, {V}']['fake']['is_']:.0f}%" for V in (10, 15)), file=sys.stderr)
    out["by time (last scan in the 7 minutes up to it)"] = names
    why = {}
    for r in D:
        c = last(r["spots"][0], r["t0"], -60)
        w = "no scan" if c is None else c["why"] or ("10 m/s or more" if c["vrot"] >= 10 else "weaker shear")
        why.setdefault(w, []).append(round(r["far"]))
    out["why"] = {w: sorted(x) for w, x in why.items()}
    print({w: (len(x), "median km", int(np.median(x))) for w, x in why.items()}, file=sys.stderr)
    v = lambda i: [c["vrot"] for r in D for s in (r["spots"][:1] if i == 0 else r["spots"][1:]) if (c := last(s, r["t0"], -60)) and c["vrot"] is not None]
    out["vrot"] = {k: [round(float(x), 1) for x in np.quantile(v(i), [0.1, 0.25, 0.5, 0.75, 0.9])] for i, k in enumerate(("tornado", "fake"))}
    print(out["vrot"], file=sys.stderr)
    json.dump(out, sys.stdout, indent=1)


if __name__ == "__main__":
    main(*sys.argv[1:3])
