"""
Learns the networks of RULES.md, part A: tornado-ahead's network A with changed storms (M), longer (L) or with far storms weighing more (W).

  python learn.py <folder with moments, looks> <out folder> <ways> [passes] [processes]     every way: three starts of three networks
  python learn.py score <networks' folder> <folder with moments, looks>                     → scores-<way>.parquet there; no truth is read

Whatever a network learns from, the pass that is kept is the one with the lowest loss on the real, unchanged storms of the fold left out.
"""
import glob
import json
import os
import sys
from multiprocessing import get_context

import numpy as np
import pandas as pd

import far  # noqa: F401  (paths)
import importlib.util

_s = importlib.util.spec_from_file_location("ahead_learn", os.path.join(far.HERE, "..", "tornado-ahead", "learn.py"))  # a learn.py of its own
A = importlib.util.module_from_spec(_s)
_s.loader.exec_module(A)

STARTS = {1: (0, 1, 2), 2: (2, 3, 4), 3: (4, 0, 1)}
LOOKS = 3


def load(folder):
    """Moments with a newest look that was there in time; looks; where each lies: as it is (n × 3), farther (n × 3); the farther km."""
    m = pd.read_parquet(f"{folder}/moments.parquet")
    at, copy, az, late, begin, maps = np.full((len(m), 3), -1), np.full((len(m), 3), -1), np.full(len(m), np.nan), 0, 0, []
    aim = {(c[0], c[1]): c[2] for j in json.load(open(f"{folder}/jobs.json")) for c in j["cells"]}
    t = m.t.to_numpy()
    for f in sorted(glob.glob(f"{folder}/?.bin")):
        b = np.memmap(f, np.uint8, "r")
        b = b[: len(b) // far_size() * far_size()].reshape(-1, 5, A.N, A.N)
        for l in open(f[:-3] + "jsonl"):
            r = json.loads(l) if l.endswith("\n") else {}
            for n, j, k, made in r.get("looks", []):
                if r["end"] + A.READY_S > t[n]:
                    late += j == 0 and not made
                    continue
                (copy if made else at)[n, j] = begin + k
                if j == 0:
                    az[n] = aim[n, 0]
        maps.append(b)
        begin += len(b)
    x, ok = np.concatenate(maps), at[:, 0] >= 0
    to = {int(k): v for k, v in json.load(open(f"{folder}/farther.json")).items()} if os.path.exists(f"{folder}/farther.json") else {}
    km = np.array([to.get(i, np.nan) for i in range(len(m))])
    # A farther storm needs a farther version of every look it has.
    whole = (copy[:, 0] >= 0) & ((copy >= 0) == (at >= 0)).all(1) & np.isfinite(km)
    copy[~whole] = -1
    print(f"{ok.sum()} of {len(m)} moments, {late} newest looks came too late, {(at[ok] >= 0).all(1).sum()} have all three, {whole[ok].sum()} also from farther away", flush=True)
    return m.assign(az=az)[ok].reset_index(drop=True), x, at[ok], copy[ok], km[ok]


def far_size():
    return 5 * A.N * A.N


def share(km, made):
    """How often each storm counts in W so that the bands of 25 km weigh as in M, where half of the storms with a farther version show it."""
    has = np.isfinite(made)
    band = lambda d: np.minimum(d // 25, 5).astype(int)
    here = np.bincount(band(km), minlength=6).astype(float)
    want = np.bincount(band(km), np.where(has, 0.5, 1.0), 6) + np.bincount(band(np.where(has, made, 0)), np.where(has, 0.5, 0.0), 6)
    return (want / np.maximum(here, 1))[band(km)]


def one(a):
    folder, way, out, passes, start, f = a
    name = f"{out}/{way}{start}{f}"
    if os.path.exists(f"{name}.json"):
        return name
    import torch
    import torch.nn.functional as F

    import base as B

    torch.set_num_threads(1)
    seed = 100 * start + f
    torch.manual_seed(seed)
    m, x, at, copy, made = load(folder)
    km = m.km.to_numpy(float)
    q, side = A.numbers(m, at), A.beam(m)
    norm = lambda d: ((d - 75) / 40).astype(np.float32)
    y, w, extra = (m.y == 1).to_numpy(np.float32), A.weight(m), A.draw(m, folder)
    has = copy[:, 0] >= 0
    if way == "W":
        s = share(km, np.where(has, made, np.nan))
        for g in (y == 1, y == 0):  # both sides keep their whole weight
            w[g] *= s[g] * w[g].sum() / (w[g] * s[g]).sum()
    left, learn = np.array([B.fold(d) == f for d in m.day]), np.flatnonzero([B.apart(d, f) for d in m.day])
    net = A.network(5 * LOOKS + 3, 4).to(memory_format=torch.channels_last)
    size = 64
    o = torch.optim.AdamW(net.parameters(), 1e-3, weight_decay=0.05)
    s = torch.optim.lr_scheduler.OneCycleLR(o, 2e-3, total_steps=passes * (len(learn) // size))
    rng, best, log = np.random.default_rng(seed), (np.inf, 0), []
    held = np.flatnonzero(left)
    for e in range(passes):
        net.train()
        for k in np.array_split(rng.permutation(learn)[: len(learn) // size * size], len(learn) // size):
            here, d = at[k].copy(), km[k].copy()
            if way == "M":
                far_ones = has[k] & (rng.random(size) < 0.5)
                here[far_ones], d[far_ones] = copy[k][far_ones], made[k][far_ones]
                u = rng.random(size)
                gone = np.flatnonzero(u < 0.3)
                here[gone, rng.integers(1, 3, len(gone))] = -1
                late = (u >= 0.3) & (u < 0.45) & (here[:, 1] >= 0)
                here[late] = np.c_[here[late, 1:], np.full(late.sum(), -1)]
            n = A.numbers(m.iloc[k].assign(km=d), here)
            z = A.batch(x, here, side[k], norm(d), LOOKS, rng)
            if way == "M":
                z = rays(z, side[k], d, rng)
            o.zero_grad()
            loss = F.binary_cross_entropy_with_logits(net(z, torch.from_numpy(n)) + torch.from_numpy(extra[k]), torch.from_numpy(y[k]), torch.from_numpy(w[k].astype(np.float32)))
            loss.backward()
            o.step()
            s.step()
        z = A.predict(net, x, at[held], q[held], side[held], norm(km[held]), LOOKS)
        v = float((w0(m)[left] * (np.logaddexp(0, z + extra[left]) - y[left] * (z + extra[left]))).sum() / w0(m)[left].sum())
        log.append(round(v, 4))
        if v < best[0]:
            best = v, e
            torch.save(net.state_dict(), f"{name}.pt")
    json.dump({"best": best, "log": log}, open(f"{name}.json", "w"))
    print(name, "best pass", best[1], round(best[0], 4), flush=True)
    return name


_w = {}


def w0(m):
    """The plain weights: the pass is chosen alike in all three ways."""
    if id(m) not in _w:
        _w[id(m)] = A.weight(m)
    return _w[id(m)]


def rays(z, side, km, rng):
    """A sector of 3 to 12 degrees without data in one look of 2 of 10 storms: no echo, no wind, calm air, rain, as learn.batch leaves holes."""
    import torch

    empty = torch.tensor([-2.0, 0, -0.5, -0.5, 1.7])[:, None]
    i = (np.arange(A.OUT) + 0.5) * 0.75 - A.OUT * 0.375
    up, right = np.meshgrid(-i, i, indexing="ij")
    for n in np.flatnonzero(rng.random(len(z)) < 0.2):
        ahead, across = side[n]
        along, off = up * ahead + right * across, right * ahead - up * across
        a = np.degrees(np.arctan2(off, np.maximum(km[n] + along, 0.5)))
        half = min(np.degrees(np.arctan2(24, max(km[n], 1))), 60)
        mid, wide = rng.uniform(-half, half), rng.uniform(3, 12)
        hole = torch.from_numpy(np.abs(a - mid) < wide / 2)
        j = rng.integers(0, LOOKS)
        z[n, 5 * j : 5 * j + 5][:, hole] = empty
    return z


def score(nets, folder):
    import torch

    torch.set_num_threads(4)
    m, x, at, *_ = load(folder)
    q, side, km = A.numbers(m, at), A.beam(m), ((m.km.to_numpy(float) - 75) / 40).astype(np.float32)
    for way in "MLW":
        z = {}
        for start, folds in STARTS.items():
            for f in folds:
                net = A.network(5 * LOOKS + 3, 4)
                net.load_state_dict(torch.load(f"{nets}/{way}{start}{f}.pt"))
                z.setdefault(start, []).append(A.predict(net, x, at, q, side, km, LOOKS))
        s = {f"A{k}": np.mean(v, 0) for k, v in z.items()}
        m.assign(**s, A=np.mean(list(s.values()), 0)).to_parquet(f"{folder}/scores-{way}.parquet")
    print(len(m), "moments scored")


if __name__ == "__main__":
    if sys.argv[1] == "score":
        score(*sys.argv[2:])
    else:
        folder, out, ways, *more = sys.argv[1:]
        os.makedirs(out, exist_ok=True)
        passes, n = int(more[0]) if more else 40, int(more[1]) if len(more) > 1 else 4
        # Start by start, all three ways of one start beside each other.
        todo = [(folder, w, out, passes, s, f) for s, folds in STARTS.items() for f in folds for w in ways]
        with get_context("spawn").Pool(n) as p:
            for _ in p.imap(one, todo, chunksize=1):
                pass
