"""
Only here the outcome comes in: which rotations of near.py were tornado storms, which were quiet (FIRST-STEP.md).

  python near_sets.py <first-step-days.txt> <from-to> <tornadoes.pkl> <folder of near.py> <out.parquet>
"""
import collections
import json
import os
import pickle
import sys

import numpy as np
import pandas as pd

import near as M  # its paths
import truth



def place(site, x, y):
    """Latitude and longitude of a place x, y km east and north of a radar."""
    la, lo = np.radians(M.N.RADARS[site])
    r, a = np.hypot(x, y) / 6371.0, np.arctan2(x, y)
    b = np.arcsin(np.sin(la) * np.cos(r) + np.cos(la) * np.sin(r) * np.cos(a))
    return float(np.degrees(b)), float(np.degrees(lo + np.arctan2(np.sin(a) * np.sin(r) * np.cos(la), np.cos(r) - np.sin(la) * np.sin(b))))


def moved(q, t):
    return truth.moved(q["lat"], q["lon"], q["u"] * (t - q["t"]), q["v"] * (t - q["t"]))


def rotations(folder, zero, sites):
    """All of one moment, the same one seen by several radars once: the nearest radar's, with the second nearest beside it."""
    got = []
    for s in sites:
        f = f"{folder}/{int(zero)}-{s}"
        if not os.path.exists(f + ".json"):
            continue
        for n, q in enumerate(json.load(open(f + ".json"))["rotations"]):
            if not q["steady"]:
                continue
            q["lat"], q["lon"] = place(s, q["x"], q["y"])
            got.append(q | dict(site=s, far=float(np.hypot(q["x"], q["y"])), file=f, n=n))
    got.sort(key=lambda q: q["far"])
    out = []
    for q in got:
        for p in out:
            la, lo = moved(q, p["t"])
            if truth.km(p["lat"], p["lon"], la, lo) <= 6:
                if p["site"] != q["site"]:
                    p["others"].append(q)
                break
        else:
            out.append(q | dict(others=[]))
    return out


def main(listed, span, tors, folder, out):
    a, b = (int(x) for x in span.split("-"))
    tor = pickle.load(open(tors, "rb"))
    m, why, rows = M.moments(open(listed).read().split()[a:b], tor), collections.Counter(), []
    for k, q in enumerate(m):
        zero, T = q["t0"] - M.LEAD, q["t0"]
        far = truth.km(M.N.SL[:, 0], M.N.SL[:, 1], q["lat"], q["lon"])
        R = rotations(folder, zero, [M.N.SITES[i] for i in np.flatnonzero(far <= M.REGION)])
        near = [p for p in tor if zero - 7200 <= p["t0"] <= T + 1800]
        d = [float(truth.km(*moved(r, T), q["lat"], q["lon"])) for r in R]
        i = int(np.argmin(d)) if d else -1
        if i < 0 or d[i] > 10:
            why["no rotation found at zero" + (" (no radar at 25 to 100 km)" if not ((far >= 25) & (far <= 110)).any() else "")] += 1
            i = -1  # its quiet storms can still be looked at as pictures
        elif any(p["t0"] < T and p["id"] != q["id"] and truth.km(*moved(R[i], p["t0"]), p["lat"], p["lon"]) <= 25 for p in near):
            why["another tornado of the storm before"] += 1
            i = -1
        if i >= 0:
            why["in a line" if R[i]["line"] else "a storm of its own"] += 1
        for j, r in enumerate(R):
            if j != i:
                if not r["alive"] or any(truth.km(*moved(r, p["t0"]), p["lat"], p["lon"]) <= 25 for p in near):
                    continue
            v = [w[1] for w in r["back"][:4] if w[1] is not None]
            o = [np.mean([w[1] for w in p["back"][:4] if w[1] is not None]) for p in r["others"][:1]]
            rows.append(dict(set=f"{q['day']}-{k}", day=q["day"], name=f"{int(zero)}-{r['site']}-{r['n']}", tor=j == i, ef=q["ef"], line=r["line"], site=r["site"], far=r["far"], file=r["file"], n=r["n"], vrot=r["vrot"], rot=float(np.mean(v)), rot2=float(o[0]) if o else np.nan, lat=r["lat"], lon=r["lon"], back=json.dumps(r["back"]), back2=json.dumps(r["others"][0]["back"]) if r["others"] else ""))
    s = pd.DataFrame(rows)
    s.to_parquet(out)
    print(len(m), "tornadoes:", dict(why))
    own = s[~s.line]
    print("storms of their own: tornado", int(own.tor.sum()), "quiet", int((~own.tor).sum()), "| in lines: tornado", int(s[s.line].tor.sum()), "quiet", int((s.line & ~s.tor).sum()))
    n = own.groupby("set").tor.agg(["sum", "size"])
    print("sets with both, own only:", int(((n["sum"] == 1) & (n["size"] > 1)).sum()), "| days", own[own.tor].day.nunique(), "| seen by two radars", round(100 * own.rot2.notna().mean()), "of 100")


if __name__ == "__main__":
    main(*sys.argv[1:6])
