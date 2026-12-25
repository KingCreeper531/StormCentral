"""
What decides (PLAN.md), on the chances of learn.py:  python judge.py <tables> <chances> [try…]

A: first strokes seen, covering as much ground as NOAA's 50% within 10 km. B: does the chance come true for the place, and does it say more
than the simplest honest ones? Ranges 99%, blocks of 5 days drawn again. Places where nothing was near count as "0", struck or not.
"""
import glob
import os
import sys

import numpy as np
import pandas as pd
import pyarrow.parquet as pq

import grids_at as G

sys.path.insert(0, os.path.join(G.HERE, "../storm-hail-wind"))
import count as C  # noqa: E402

BANDS = np.r_[0, 0.01, 0.05, np.arange(0.1, 1.0, 0.1), 1.01]


def main(folder, out, *tries):
    tries = tries or ("one", "two", "three", "all")
    days = sorted(os.path.basename(f)[:10] for f in glob.glob(f"{out}/2*.parquet"))
    warm = np.array(["04" <= d[5:7] <= "09" for d in days])
    free = np.array(["04" <= d[5:7] <= "09" for d in G.R.free() if d >= "2022-08-01"])
    w = np.where(warm, free.sum() / warm.sum(), (~free).sum() / (~warm).sum())
    W = C.draws(days) * w[:, None]
    grid = np.unique(np.r_[np.linspace(0.005, 0.1, 40), np.linspace(0.1, 0.95, 60)])
    n = {t: np.zeros((3, len(grid), len(days))) for t in tries}  # covered, first strokes seen, struck places seen
    base, all_, brier = np.zeros((3, len(days))), np.zeros((3, len(days))), {t: np.zeros((3, len(days))) for t in (*tries, "noaa", "noaatop", "rule")}
    cal = {t: np.zeros((3, 3, len(BANDS) - 1, len(days))) for t in (*tries, "noaa", "rule")}  # all, no stroke yet, with one; rows, struck, said
    for i, d in enumerate(days):
        q = pd.read_parquet(f"{out}/{d}.parquet")
        a = pd.read_parquet(f"{folder}/{d}.parquet", columns=["_k"]).attrs
        y, first, known = q._y30.to_numpy(), (q._y30 & ~q._before).to_numpy(), q._known.to_numpy()
        times = a["times"] * a["places"]
        all_[:, i] = times, first.sum() + a["outside"][1], y.sum() + a["outside"][0]
        b = q._top.to_numpy() >= 50
        base[:, i] = b.sum(), (b & first).sum(), (b & y).sum()
        for t in brier:
            e = (q[t].to_numpy() - y) ** 2
            brier[t][:, i] = e.sum() + a["outside"][0], e[~known].sum() + a["outside"][0], e[known].sum()
        for t in tries:
            s = q[t].to_numpy()
            for k, m in enumerate((np.ones(len(q), bool), first, y)):
                h = np.histogram(s[m], np.r_[-1, grid, 9])[0]
                n[t][k, :, i] = h[::-1].cumsum()[::-1][1:]
        for t in cal:
            z = np.digitize(q[t].to_numpy(), BANDS) - 1
            for k, m in enumerate((np.ones(len(q), bool), ~known, known)):
                for j, v in enumerate((np.ones(len(q)), y, q[t].to_numpy())):
                    cal[t][k, j, :, i] = np.bincount(z[m], v[m], len(BANDS) - 1)
    total = lambda x: x @ w
    share = lambda x, y: f"{100 * total(x) / total(y):.1f} [{', '.join(f'{100 * v:.1f}' for v in C.between((x @ W) / (y @ W)))}]"
    big = np.setdiff1d(np.arange(len(days)), np.argsort(-all_[1], kind="stable")[:3])
    goal = total(base[0])
    print(f"{len(days)} days, {int(all_[1].sum())} first strokes of {int(all_[2].sum())} struck places; ground covered {100 * goal / total(all_[0]):.2f} of 100. Over the MRMS chance only, not over LightningCast.\n\nA. first strokes seen, of 100, at the same ground")
    print(f"  {'NOAA 50%':10s} {share(base[1], all_[1])}; struck of covered {share(base[2], base[0])}")
    for t in tries:
        x, ok = C.at_marks(n[t], w, goal)
        diff = x[1] - base[1]
        r = lambda j: f"{100 * (diff[j] @ w[j]) / (all_[1][j] @ w[j]):+.1f} [{', '.join(f'{100 * v:+.1f}' for v in C.between((diff[j] @ W[j]) / (all_[1][j] @ W[j])))}]"
        print(f"  {t:10s} {share(x[1], all_[1])}; struck of covered {share(x[2], x[0])}; more than NOAA {r(np.arange(len(days)))}, without the 3 biggest days {r(big)}{'' if ok else ' (levels too few)'}")
    print("\nB. Brier score, lower is better; how much better than NOAA's chance through a curve, than the rule's curve, of 100")
    for t in brier:
        s = [f"{100 * (1 - total(brier[t][0]) / total(brier[o][0])):+.1f} [{', '.join(f'{100 * v:+.1f}' for v in C.between(1 - (brier[t][0] @ W) / (brier[o][0] @ W)))}]" for o in ("noaa", "rule")]
        s += [f"{100 * (1 - total(brier[t][k]) / total(brier['noaa'][k])):+.1f}" for k in (1, 2)]
        print(f"  {t:10s} over NOAA's {s[0]}, over the rule's {s[1]}; over NOAA's without a stroke yet {s[2]}, with one {s[3]}")
    for t in cal:
        for k, name in enumerate(("all places", "no stroke yet", "with one")):
            c, line, worst = cal[t][k], [], 0
            for b in range(3, len(BANDS) - 1):
                if c[0, b].sum() >= 2000 and (c[0, b] > 0).sum() >= 20:
                    said, came = 100 * total(c[2, b]) / total(c[0, b]), 100 * total(c[1, b]) / total(c[0, b])
                    worst = max(worst, abs(said - came))
                    r = C.between(100 * (c[1, b] @ W) / np.maximum(c[0, b] @ W, 1e-9))
                    line.append(f"{said:.0f}→{came:.0f} [{r[0]:.0f}, {r[1]:.0f}]")
            print(f"  {t:8s} {name:14s} said→came: {'; '.join(line)}   farthest off {worst:.1f}")


if __name__ == "__main__":
    main(*sys.argv[1:])
