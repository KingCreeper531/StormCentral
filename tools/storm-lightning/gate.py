"""
The gate of PLAN.md.  PEOPLE=<census file> python gate.py <folder> read [processes]     then:  python gate.py <folder> show

read: 12 times a day of days.txt → <day>.npz; on every fourth day also every 10 minutes from 18 to 24 UTC → first-<day>.npz
"""
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np

import grids_at as G

sys.path.insert(0, os.path.join(G.HERE, "../storm-hail-wind"))
import count as C  # noqa: E402

DAYS = open(f"{G.HERE}/days.txt").read().split()
LATE = 300  # "now" is 5 minutes after the stamp


def one(a):
    folder, day = a
    o = f"{folder}/{day}.npz"
    if os.path.exists(o):
        return day, "there"
    P, b, rows, times, silent, N = G.Places(), G.R.O.begins(day), [], 0, 0, {m: G.Chances(day, m) for m in (30, 60)}
    H = G.Strokes(day, 30)
    with ThreadPoolExecutor(5) as ex:
        for k in range(12):
            t = b + 7200 * k
            jobs = [ex.submit(N[30].at, t + LATE), ex.submit(N[60].at, t + LATE), ex.submit(H.newest, t + LATE), *(ex.submit(H.upto, t + s) for s in (LATE, LATE + 1800, LATE + 3600))]
            got = [j.result() for j in jobs]
            if any(g is None for g in got[2:]):
                continue
            times += 1
            silent += got[0] is None
            none = [np.zeros(0)] * 3
            got[:2] = [g or none for g in got[:2]]
            (top30, own30), (top60, own60) = P.highest(*got[0][:3]), P.highest(*got[1][:3])
            known, before, a30, b30 = (P.near(*g) for g in got[2:])
            use = np.flatnonzero((top30 > 0) | (top60 > 0) | known | before | a30 | b30)
            rows.append(np.c_[np.full(len(use), k), use, top30[use], own30[use], top60[use], own60[use], known[use], before[use], a30[use], (a30 | b30)[use]])
    np.savez_compressed(o, rows=np.concatenate(rows) if rows else np.zeros((0, 10)), times=times, silent=silent, places=len(P.lat))
    return day, sum(map(len, rows)), times, silent


def firsts(a):
    """Every place's first stroke between 18:35 and 24 UTC after 30 quiet minutes: how long NOAA had said 50% (20%) within 10 km by then."""
    folder, day = a
    o = f"{folder}/first-{day}.npz"
    if os.path.exists(o):
        return day, "there"
    P, b, N = G.Places(), G.R.O.begins(day) + 6 * 3600, G.Chances(day, 30)
    H = G.Strokes(day, 5)
    with ThreadPoolExecutor(5) as ex:
        said = list(ex.map(lambda k: N.at(b + 600 * k), range(37)))
        hit = list(ex.map(lambda k: H.upto(b + 300 * k), range(1, 73)))  # ends 18:05 to 24:00
    top = np.stack([P.highest(*s[:3])[0] if s else np.zeros(len(P.lat)) for s in said])
    struck = np.stack([P.near(*h) if h else np.zeros(len(P.lat), bool) for h in hit])
    out = []
    for i in range(7, 72):
        new = np.flatnonzero(struck[i] & ~struck[max(0, i - 6) : i].any(0))
        begins = b + 300 * i  # the stroke came in the 5 minutes from here on: counted as its beginning, so never too early
        for p in new:
            lead = []
            for level in (50, 20):
                w = [begins - (b + 600 * k) for k in range(37) if top[k, p] >= level and 0 <= begins - (b + 600 * k) <= 3600]
                lead.append(max(w) / 60 if w else -1)
            out.append((p, i, *lead))
    np.savez_compressed(o, rows=np.array(out, float).reshape(-1, 4), gaps=sum(s is None for s in said))
    return day, len(out)


def show(folder):
    z = {d: np.load(f"{folder}/{d}.npz") for d in DAYS}
    r = np.concatenate([np.c_[np.full(len(z[d]["rows"]), i), z[d]["rows"]] for i, d in enumerate(DAYS)])
    times, places = sum(int(x["times"]) for x in z.values()), int(z[DAYS[0]]["places"])
    day = r[:, 0].astype(int)
    warm = np.array(["04" <= d[5:7] <= "09" for d in DAYS])
    n = [sum(d >= "2022-08" and "04" <= d[5:7] <= "09" for d in G.R.free()), sum(d >= "2022-08" and not "04" <= d[5:7] <= "09" for d in G.R.free())]
    w = np.where(warm, n[0] / warm.sum(), n[1] / (~warm).sum())
    W = C.draws(DAYS) * w[:, None]
    per = lambda m: np.bincount(day[m], minlength=len(DAYS)).astype(float)
    top30, own30, top60, own60 = r[:, 3], r[:, 4], r[:, 5], r[:, 6]
    known, before, s30, s60 = (r[:, k] > 0 for k in (7, 8, 9, 10))
    share = lambda a, b: f"{100 * (a @ w) / max(b @ w, 1e-9):.0f} [{', '.join(f'{100 * v:.0f}' for v in C.between((a @ W) / np.maximum(b @ W, 1e-9)))}]"
    print(len(DAYS), "days,", times, "times,", places, "places; ranges 99%; at", sum(int(x["silent"]) for x in z.values()), "times no grid of the last 15 minutes had come: NOAA says nothing then")
    for name, v, s in (("30 min, at the place", own30, s30), ("30 min, highest within 10 km", top30, s30), ("60 min, at the place", own60, s60), ("60 min, highest within 10 km", top60, s60)):
        print(name, "said → struck:", "; ".join(f"{lo}-{hi - 1} ({(v[m]).mean():.0f}) → {share(per(m & s), per(m))}" for lo, hi in zip((1, 10, 20, 30, 40, 50, 60, 70, 80, 90), (10, 20, 30, 40, 50, 60, 70, 80, 90, 101)) if (m := (v >= lo) & (v < hi)).sum() > 100))
    print("same number for 30 and 60 minutes at", round(100 * float((own30 == own60)[(own30 > 0) | (own60 > 0)].mean())), "of 100 places; middle difference where not", np.median(np.abs(own30 - own60)[own30 != own60]) if (own30 != own60).any() else 0)
    for name, s, v in (("30", s30, top30), ("60", s60, top60)):
        print(f"\n{name} minutes")
        for rule, m in (("NOAA 50% within 10 km", v >= 50), ("NOAA 20%", v >= 20), ("NOAA 80%", v >= 80), ("a stroke within 10 km in the last 30 min", known), ("either NOAA 50% or a stroke", (v >= 50) | known)):
            first = s & ~before
            print(f"  {rule:42s} covers {100 * (per(m) @ w) / (w @ np.array([float(z[d]['times']) for d in DAYS]) * places):.2f} of 100, struck {share(per(m & s), per(m))}, of all struck places seen {share(per(m & s), per(s))}, first strokes seen {share(per(m & first), per(first))}")
    print("struck places", int(s30.sum()), "first strokes among them", int((s30 & ~before).sum()))
    f = [np.load(f"{folder}/first-{d}.npz")["rows"] for d in DAYS[::4]]
    x = np.concatenate(f)
    k = np.repeat(np.arange(len(f)), [len(a) for a in f])
    for c, level in ((2, 50), (3, 20)):
        got = x[:, c] >= 0
        q = [np.mean(x[k == j, c] >= 10) for j in range(len(f)) if (k == j).sum() >= 20]
        print(f"every 10 min, 18 to 24 UTC, {len(f)} days, {len(x)} first strokes: NOAA had said {level}% within the hour before: {100 * got.mean():.0f} of 100, 10 minutes before or more {100 * (x[:, c] >= 10).mean():.0f} (by day from {100 * min(q):.0f} to {100 * max(q):.0f}), 20 or more {100 * (x[:, c] >= 20).mean():.0f}; minutes ahead when it had, middle {np.median(x[got, c]):.0f}")


if __name__ == "__main__":
    folder = sys.argv[1]
    os.makedirs(folder, exist_ok=True)
    if sys.argv[2] == "show":
        show(folder)
    else:
        with Pool(int(sys.argv[3]) if len(sys.argv) > 3 else 2) as p:
            for f, ds in ((one, DAYS), (firsts, DAYS[::4])):
                for r in p.imap_unordered(f, [(folder, d) for d in ds]):
                    print(*r, flush=True)
