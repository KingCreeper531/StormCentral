"""
Rotation near the ground at a moment, on every radar around, by one rule that never knows a tornado (FIRST-STEP.md).

  python near.py <first-step-days.txt> <how many days, from-to> <tornadoes.pkl> <out folder> [processes]

A job is a moment (zero) and a radar. The tornadoes only pick the moments and a region of 300 km; nothing of them goes into a job.
Needs research/line-swirls of branch question-line-swirls on the path (level2, lines, swirl, real, radar, truth).
"""
import json
import os
import pickle
import random
import sys
import time
import warnings
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
from scipy import ndimage as ni

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:] = [p for p in sys.path if os.path.abspath(p or ".") != HERE] + [HERE]  # line-swirls' files of the same names come first
import level2 as L  # noqa: E402
import lines as N
import radar
import real as R
import swirl as S
import truth

warnings.filterwarnings("ignore")
LEAD, BACK, REGION, NEAR, FAR = 1800, 2150, 300, 25, 100
SIZE = 3_400_000  # the first lowest cuts of a volume are within the first megabytes


def moments(days, tor):
    """Up to 4 tornadoes a day, 30 minutes or more apart, none within 40 km in the 2 hours before."""
    out = []
    for d in days:
        q = sorted((x for x in tor if x["day"] == d), key=lambda x: x["t0"])
        ok = [a for a in q if not any(0 < a["t0"] - b["t0"] <= 7200 and truth.km(a["lat"], a["lon"], b["lat"], b["lon"]) <= 40 for b in q)]
        random.Random(d).shuffle(ok)
        got = []
        for a in ok:
            if len(got) < 4 and all(abs(a["t0"] - b["t0"]) >= 1800 for b in got):
                got.append(a)
        out += got
    return out


def lowest(key):
    """The first reflectivity cut and the first wind cut below 0.75 degrees, all around."""
    r = radar.get(f"{radar.L2}/{key}", {"Range": f"bytes=0-{SIZE - 1}"})
    if r is None:
        return None, None
    try:
        cuts = [c for c in L.volume(L.plain(r.content), 0, 180.1, want=("REF", "VEL"), top=0.75) if len(c["az"]) > 300]
    except Exception:
        return None, None
    ref, vel = next((c for c in cuts if "REF" in c), None), next((c for c in cuts if "VEL" in c), None)
    if vel is not None and "REF" not in vel and ref is not None:  # older scans keep the echo in the cut before
        k = np.abs((vel["az"][:, None] - ref["az"][None, :] + 180) % 360 - 180).argmin(1)
        vel = vel | dict(REF=ref["REF"][k], REF_r=ref["REF_r"])
    return ref, vel


def around(c):
    """Places of the strongest turning, 6 km apart, on the whole cut: x, y, strongest first."""
    o = np.argsort(c["az"])
    az, j = c["az"][o], np.flatnonzero((c["VEL_r"] >= NEAR - 3) & (c["VEL_r"] <= FAR + 3))
    if len(j) < 50:
        return []
    v = c["VEL"][np.ix_(o, j)].astype(np.float32)
    k = np.clip(np.rint((c["VEL_r"][j] - c["REF_r"][0]) / (c["REF_r"][1] - c["REF_r"][0])).astype(int), 0, len(c["REF_r"]) - 1) if "REF" in c else None
    z = np.nan_to_num(c["REF"][np.ix_(o, k)], nan=-99) if k is not None else np.full(v.shape, 99.0)
    v = np.where(z >= 5, v, np.nan)
    w = max(8, int(20 / np.median(np.diff(az))))  # a piece of the other end on both sides
    az2, v2 = np.r_[az[-w:] - 360, az, az[:w] + 360], np.concatenate([v[-w:], v, v[:w]])
    r = c["VEL_r"][j].astype(float)
    s = S.shear(L.dealias(v2, c["nyq"]).astype(float), np.radians(az2), r)[w:-w]
    X, Y = r * np.sin(np.radians(az))[:, None], r * np.cos(np.radians(az))[:, None]
    s = np.where((r >= NEAR) & (r <= FAR), np.nan_to_num(s, nan=0), 0)
    top = np.flatnonzero(s.ravel() >= 0.003)
    top, got = top[np.argsort(-s.ravel()[top])], []
    P = np.zeros((0, 2))
    x, y = X.ravel(), Y.ravel()
    for i in top:
        if len(got) >= 60:
            break
        if not len(P) or (np.hypot(P[:, 0] - x[i], P[:, 1] - y[i]) >= 6).all():
            got.append((float(x[i]), float(y[i])))
            P = np.array(got)
    return got


def one(a):
    f, zero, site = a
    if os.path.exists(f + ".json"):
        return None
    begin, out, keep = time.time(), dict(zero=zero, site=site, why=None, rotations=[]), {}
    try:
        vs = {k: v for k, v in N.volumes(site, zero - BACK - 330, zero + LEAD + 60).items()}
        before = [k for k in vs if zero - BACK - 330 <= k <= zero - 25]
        if len(before) < 4 or zero - before[-1] > 660:
            out["why"] = "no scans"
        else:
            after = [k for k in vs if zero + 900 <= k <= zero + LEAD + 60]
            with ThreadPoolExecutor(3) as ex:
                last = lowest(vs[before[-1]])
                if last[1] is None:
                    out["why"] = "no wind"
                elif not (np.nan_to_num(last[0]["REF"][:, (last[0]["REF_r"] > NEAR) & (last[0]["REF_r"] < FAR)], nan=-99) >= 45).sum() > 20:
                    out["why"] = "no storm"
                if out["why"] is None:
                    c, ref = last[1], last[0]
                    small = [q for x, y in around(c) if (q := S.look(c, x, y, 3))["vrot"] is not None and q["vrot"] >= 10]
                    small.sort(key=lambda q: -q["vrot"])
                    pick = []
                    for q in small:
                        if NEAR <= np.hypot(q["x"], q["y"]) <= FAR and all(np.hypot(q["x"] - p["x"], q["y"] - p["y"]) >= 6 for p in pick):
                            pick.append(q)
                    z = N.grid(ref, "REF")
                    X = np.arange(-N.HALF, N.HALF + 1)
                    strong = z >= 40
                    disc = lambda m, x, y, km: bool(m[(np.hypot(X[None, :] - x, X[:, None] - y) <= km)].any())
                    pick = [q for q in pick if disc(strong, q["x"], q["y"], 5)]
                    out["seen"] = len(pick)
                    for q in pick:
                        q["check"] = R.measure(c, q["x"], q["y"])
                        q["real"] = bool(R.real(q["check"]))
                    pick = [q for q in pick if q["real"]]
                    if pick:
                        cuts = {before[-1]: last} | dict(zip(before[:-1], ex.map(lambda k: lowest(vs[k]), before[:-1])))
                        end = lowest(vs[after[-1]])[0] if after else None
                        zend = N.grid(end, "REF") >= 40 if end is not None else None
                        old = [k for k in before[:-1] if cuts[k][0] is not None]
                        for n, q in enumerate(pick):
                            if old:
                                b = min(old, key=lambda k: abs(ref["t"] - cuts[k][0]["t"] - 600))
                                q["u"], q["v"] = S.drift(cuts[b][0], ref, ref["t"] - cuts[b][0]["t"], q["x"], q["y"])
                            else:
                                q["u"], q["v"] = 0.0, 0.0
                            x, y, t, row, lost = q["x"], q["y"], q["t"], [[q["t"] - zero, q["vrot"], q["shear"]]], 0
                            for k in reversed(before[:-1]):
                                w = cuts[k][1]
                                if w is None:
                                    continue
                                g = S.look(w, x + q["u"] * (w["t"] - t), y + q["v"] * (w["t"] - t), 4)
                                if g["vrot"] is None:
                                    row.append([w["t"] - zero, None, None])
                                    lost += 1
                                    if lost > 3:
                                        break
                                    continue
                                lost = 0
                                row.append([w["t"] - zero, g["vrot"], g["shear"]])
                                x, y, t = g["x"], g["y"], g["t"]
                            q["back"] = row
                            q["steady"] = sum((r[1] or 0) >= 8 for r in row[:4]) >= 3
                            s35, s40 = N.shape(z, q["x"], q["y"], 35), N.shape(z, q["x"], q["y"], 40)
                            q["line"], q["s35"], q["s40"] = bool(N.is_line(s35) or N.is_line(s40)), s35, s40
                            e = end["t"] - q["t"] if end is not None else 0
                            q["alive"] = None if zend is None else disc(zend, q["x"] + q["u"] * e, q["y"] + q["v"] * e, 10)
                            g = S.sector(c, q["x"], q["y"], 25)
                            keep[f"v{n}"] = N.grid(dict(az=np.degrees(g[0]) % 360, VEL=g[2], VEL_r=g[1]), "VEL", 15, q["x"], q["y"], 0.5).astype(np.float16)
                            keep[f"e{n}"] = N.grid(c, "REF", 15, q["x"], q["y"], 0.5).astype(np.float16) if "REF" in c else np.full((61, 61), np.nan, np.float16)
                    out["rotations"] = pick
    except Exception as e:
        out["why"] = f"{type(e).__name__}: {e}"[:200]
    if keep:
        np.savez_compressed(f + ".npz", **keep)
    json.dump(out, open(f + ".part", "w"), default=float)
    os.rename(f + ".part", f + ".json")
    return site, out["why"], out.get("seen"), len(out["rotations"]), sum(q["steady"] for q in out["rotations"]), round(time.time() - begin, 1)


if __name__ == "__main__":
    a, b = (int(x) for x in sys.argv[2].split("-"))
    days, out = open(sys.argv[1]).read().split()[a:b], sys.argv[4]
    os.makedirs(out, exist_ok=True)
    m = moments(days, pickle.load(open(sys.argv[3], "rb")))
    jobs = []
    for q in m:
        zero = q["t0"] - LEAD
        far = truth.km(N.SL[:, 0], N.SL[:, 1], q["lat"], q["lon"])
        jobs += [(f"{out}/{int(zero)}-{N.SITES[k]}", float(zero), N.SITES[k]) for k in np.flatnonzero(far <= REGION)]
    jobs = sorted(set(jobs))
    print(len(days), "days,", len(m), "moments,", len(jobs), "scans of a radar at a moment", flush=True)
    random.Random(1).shuffle(jobs)
    with Pool(int(sys.argv[5]) if len(sys.argv) > 5 else 4, maxtasksperchild=60) as p:
        for n, r in enumerate(p.imap_unordered(one, jobs)):
            if r and (n < 12 or n % 50 == 0):
                print(n, *r, flush=True)
