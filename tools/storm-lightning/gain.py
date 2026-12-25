"""
What the gain of judge.py is made of, asked after its result (a check, not an idea):  python gain.py <tables> <chances> <folder for early strokes>

1. First strokes where the satellite had seen no flash within 10 km in the last ten minutes: there nobody could hear thunder.
2. First strokes that come 10 to 30 minutes after "now", not at once.
3. The simplest rule with the satellite: the distance to the nearest flash, nothing learned.
Always at the ground NOAA's 50% within 10 km covers: over all places, and in 1 also over the places without a flash only.
"""
import glob
import os
import sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

import numpy as np
import pandas as pd

import grids_at as G

sys.path.insert(0, os.path.join(G.HERE, "../storm-hail-wind"))
import count as C  # noqa: E402

TRIES = ("one", "two", "three", "all")


def early(a):
    """Places struck by the 10th minute (30-minute grids that end then), per time of a day."""
    d, o = a
    if os.path.exists(o):
        return
    P, s, b = early.P if hasattr(early, "P") else G.Places(), G.Strokes(d, 30), G.R.O.begins(d)
    early.P = P
    with ThreadPoolExecutor(4) as net:
        g = list(net.map(lambda k: s.upto(b + 7200 * k + 900), range(12)))
    np.save(o, np.stack([np.full(len(P.lat), 2, np.int8) if x is None else P.near(*x).astype(np.int8) for x in g]))


def main(folder, out, tmp):
    os.makedirs(tmp, exist_ok=True)
    days = sorted(os.path.basename(f)[:10] for f in glob.glob(f"{out}/2*.parquet"))
    G.R.allowed(days)
    with ProcessPoolExecutor(3) as ex:
        list(ex.map(early, [(d, f"{tmp}/{d}.npy") for d in days]))
    warm = np.array(["04" <= d[5:7] <= "09" for d in days])
    free = np.array(["04" <= d[5:7] <= "09" for d in G.R.free() if d >= "2022-08-01"])
    w = np.where(warm, free.sum() / warm.sum(), (~free).sum() / (~warm).sum())
    W = C.draws(days) * w[:, None]
    grid = np.unique(np.r_[np.linspace(0.005, 0.1, 40), np.linspace(0.1, 0.95, 60)])
    names = (*TRIES, "nearest flash")
    grids = {t: grid for t in TRIES} | {"nearest flash": np.linspace(0.02, 0.999, 300)}
    kinds = ("all first strokes", "a flash within 10 km already", "no flash within 10 km yet", "after 10 to 30 minutes", "after 10 to 30, no flash yet")
    n = {t: np.zeros((8, len(grids[t]), len(days))) for t in names}  # ground; first strokes by kind; ground without a flash; its first strokes
    base, every, gone = np.zeros((8, len(days))), np.zeros((8, len(days))), 0
    for i, d in enumerate(days):
        q = pd.read_parquet(f"{out}/{d}.parquet")
        x = pd.read_parquet(f"{folder}/{d}.parquet", columns=["a_km_flash", "_k", "_place"])
        assert (x._k.to_numpy() == q._k.to_numpy()).all() and (x._place.to_numpy() == q._place.to_numpy()).all()
        first, km = (q._y30 & ~q._before).to_numpy(), x.a_km_flash.to_numpy()
        e = np.load(f"{tmp}/{d}.npy")[q._k.to_numpy(), q._place.to_numpy()]
        gone += int((first & (e == 2)).sum())
        late, quiet = first & (e == 0), km > 10
        m = np.stack([np.ones(len(q), bool), first, first & ~quiet, first & quiet, late, late & quiet, quiet, first & quiet])
        b = q._top.to_numpy() >= 50
        base[:, i], every[:, i] = (m & b).sum(1), m.sum(1)
        for t in names:
            s = q[t].to_numpy() if t in q else 1 - km / 100
            for k in range(8):
                n[t][k, :, i] = np.histogram(s[m[k]], np.r_[-1, grids[t], 9])[0][::-1].cumsum()[::-1][1:]
    print(f"{len(days)} days; {gone} first strokes without a grid for the 10th minute")
    share = lambda x, y: f"{100 * (x @ w) / (y @ w):.1f} [{', '.join(f'{100 * v:.1f}' for v in C.between((x @ W) / (y @ W)))}]"
    more = lambda x, y: f"{100 * (x @ w) / (y @ w):+.1f} [{', '.join(f'{100 * v:+.1f}' for v in C.between((x @ W) / (y @ W)))}]"
    at = {t: C.at_marks(n[t], w, base[0] @ w)[0] for t in names}
    for k, name in enumerate(kinds, 1):
        print(f"\n{name}: {100 * (every[k] @ w) / (every[1] @ w):.0f} of 100 first strokes\n  NOAA 50%       {share(base[k], every[k])}")
        for t in names:
            print(f"  {t:14s} {share(at[t][k], every[k])}; more than NOAA {more(at[t][k] - base[k], every[k])}; than nearest flash {more(at[t][k] - at['nearest flash'][k], every[k])}")
    print(f"\nonly places without a flash within 10 km, at the ground NOAA's 50% covers there\n  NOAA 50%       {share(base[7], every[7])}; struck first of covered {share(base[7], base[6])}")
    for t in names:
        y = C.at_marks(n[t][6:], w, base[6] @ w)[0]
        print(f"  {t:14s} {share(y[1], every[7])}; struck first of covered {share(y[1], y[0])}; more than NOAA {more(y[1] - base[7], every[7])}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
