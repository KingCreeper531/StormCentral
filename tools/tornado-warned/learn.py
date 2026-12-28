"""
Learns the five networks of PLAN.md, and the control.

  python learn.py <folder with moments, looks> <out folder> [passes] [folds]        one process a fold, one thread each
  python learn.py <folder> speed                                                    examples a second
"""
import glob
import json
import os
import sys
import time
from multiprocessing import get_context

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", "tornado-ahead")]
N, OUT, LAYERS, READY_S = 80, 72, 10, 25
# No echo, no wind, calm, rain: a hole must not look like a sign. In the units of the pictures.
EMPTY = [-2.0, 0.0, -2.0, 1.7, -0.5] * 2


def read(folder):
    """The moments whose four looks are there, and the newest one in time: rows, looks (memory-mapped), numbers of the looks (moments x 4)."""
    m = pd.read_parquet(f"{folder}/moments.parquet")
    at, beam, end = np.full((len(m), 4), -1), np.zeros((len(m), 2), np.float32), np.full(len(m), np.inf)
    info = np.full((len(m), 4, 6), np.nan)
    maps, begin = [], 0
    for f in sorted(glob.glob(f"{folder}/?.bin")):
        b = np.memmap(f, np.uint8, "r")
        b = b[: len(b) // (LAYERS * N * N) * LAYERS * N * N].reshape(-1, LAYERS, N, N)
        for l in open(f[:-3] + "jsonl"):
            r = json.loads(l)
            for n, j, k, ahead, right, *dv in r.get("looks", []):
                at[n, j] = begin + k
                info[n, j] = [r["end"][1], *r["el"], r["nyq"][0], r["rays"][0], *(dv or [np.nan])]
                if j == 0:
                    beam[n], end[n] = (ahead, right), r["end"][1]
        maps.append(b)
        begin += len(b)
    late = (end + READY_S > m.t) & np.isfinite(end)
    ok = (at >= 0).all(1) & ~late
    print(f"{ok.sum()} of {len(m)} moments; newest look too late {int(late.sum())}; {m[ok].y.value_counts().to_dict() if 'y' in m else ''}", flush=True)
    return m[ok].reset_index(drop=True), Maps(maps), at[ok], beam[ok], info[ok]


class Maps:
    """Several files as one array of looks."""

    def __init__(self, maps):
        self.maps, self.begin = maps, np.cumsum([0] + [len(b) for b in maps])

    def __getitem__(self, i):
        i = np.asarray(i)
        out = np.empty((*i.shape, *self.maps[0].shape[1:]), np.uint8)
        w = np.searchsorted(self.begin, i, "right") - 1
        for k, b in enumerate(self.maps):
            q = w == k
            if q.any():
                out[q] = b[i[q] - self.begin[k]]
        return out


def network(channels, more, w=24):
    import torch
    import torch.nn as nn

    class Net(nn.Module):
        def __init__(self):
            super().__init__()
            L = []
            for a, b in ((channels, w), (w, 2 * w), (2 * w, 3 * w), (3 * w, 4 * w)):
                for c in (a, b):
                    L += [nn.Conv2d(c, b, 3, padding=1, bias=False), nn.BatchNorm2d(b), nn.ReLU()]
                L += [nn.MaxPool2d(2)]
            self.see, self.say = nn.Sequential(*L), nn.Sequential(nn.Dropout(0.5), nn.Linear(4 * w + more, 32), nn.ReLU(), nn.Linear(32, 1))

        def forward(self, x, q):
            return self.say(torch.cat([self.see(x).amax((2, 3)), q], 1))[:, 0]

    return Net()


def batch(x, at, beam, km, rng=None):
    """Bytes to layers, 72 x 72; with rng moved and turned a little."""
    import torch
    import torch.nn.functional as F

    n = len(at)
    z = torch.from_numpy(x[at].astype(np.float32))
    gone = z == 0
    z = torch.where(gone, torch.tensor(EMPTY)[None, None, :, None, None].expand_as(z), (z - 128) / 64).reshape(n, -1, N, N)
    a = np.zeros(n) if rng is None else np.radians(rng.uniform(-15, 15, n))
    d = np.zeros((2, n)) if rng is None else rng.uniform(-2, 2, (2, n)) * 2 / N
    c, s, k = np.cos(a), np.sin(a), OUT / N
    t = torch.from_numpy(np.stack([np.stack([k * c, -k * s, d[0]], 1), np.stack([k * s, k * c, d[1]], 1)], 1).astype(np.float32))
    z = F.grid_sample(z, F.affine_grid(t, (n, z.shape[1], OUT, OUT), align_corners=False), align_corners=False, padding_mode="border")
    up, right = beam[:, 0] * c + beam[:, 1] * s, beam[:, 1] * c - beam[:, 0] * s
    e = torch.from_numpy(np.stack([up, right, km], 1).astype(np.float32))[:, :, None, None].expand(n, 3, OUT, OUT)
    return torch.cat([z, e], 1).to(memory_format=torch.channels_last)


def weight(m):
    """Both sides the same in every range of path 1's chance; from 0.2 on a storm counts once on the no side. A range without storms on both sides counts nothing."""
    w = np.ones(len(m))
    many = ((m.y == 0) & (m.level >= 4)).to_numpy()
    w[many] = 1 / m[many].groupby(["day", "storm", "level"]).day.transform("size")
    out = np.zeros(len(m))
    for k in m.level.unique():
        q = (m.level == k).to_numpy()
        side = [q & (m.y == v).to_numpy() for v in (0, 1)]
        if min(w[z].sum() for z in side) >= 5:
            for z in side:
                out[z] = w[z] / w[z].sum() * side[1].sum()
    return out / out.mean()


scaled = lambda m: ((m.km.to_numpy(float) - 75) / 40).astype(np.float32)


def predict(net, x, at, beam, km):
    import torch

    net.eval()
    with torch.no_grad():
        return np.concatenate([net(batch(x, at[i : i + 128], beam[i : i + 128], km[i : i + 128]), torch.from_numpy(km[i : i + 128, None])).numpy() for i in range(0, len(at), 128)]).astype(float)


def one(a):
    folder, out, passes, f = a
    import torch

    import base as B

    torch.set_num_threads(1)
    torch.manual_seed(f)
    m, x, at, beam, _ = read(folder)
    km, y, w = scaled(m), m.y.to_numpy(np.float32), weight(m)
    left, may = np.array([B.fold(d) == f for d in m.day]), np.array([B.apart(d, f) for d in m.day])
    learn = np.flatnonzero(may & (w > 0))
    net = network(4 * LAYERS + 3, 1).to(memory_format=torch.channels_last)
    size, rng = 64, np.random.default_rng(f)
    n = len(learn) // size
    o = torch.optim.AdamW(net.parameters(), 1e-3, weight_decay=0.05)
    s = torch.optim.lr_scheduler.OneCycleLR(o, 2e-3, total_steps=passes * n)
    best, log, k0 = (np.inf, 0), [], np.flatnonzero(left)
    for e in range(passes):
        net.train()
        for k in rng.permutation(learn)[: n * size].reshape(n, size):
            o.zero_grad()
            torch.nn.functional.binary_cross_entropy_with_logits(net(batch(x, at[k], beam[k], km[k], rng), torch.from_numpy(km[k, None])), torch.from_numpy(y[k]), torch.from_numpy(w[k].astype(np.float32))).backward()
            o.step()
            s.step()
        z = predict(net, x, at[k0], beam[k0], km[k0])
        v = float((w[k0] * (np.logaddexp(0, z) - y[k0] * z)).sum() / w[k0].sum())
        log.append(round(v, 4))
        if v < best[0]:
            best, held = (v, e), z
            torch.save(net.state_dict(), f"{out}/{f}.pt")
        print(f, "pass", e, round(v, 4), flush=True)
    m[left].assign(score=held, w=w[k0]).to_parquet(f"{out}/{f}-left.parquet")
    return f, best, log


if __name__ == "__main__":
    folder, out, *more = sys.argv[1:]
    if out == "speed":
        import torch

        torch.set_num_threads(4)
        m, x, at, beam, _ = read(folder)
        net, km, y = network(4 * LAYERS + 3, 1).to(memory_format=torch.channels_last), scaled(m), torch.from_numpy(m.y.to_numpy(np.float32))
        o, rng = torch.optim.AdamW(net.parameters(), 1e-3), np.random.default_rng(0)
        for i in range(25):
            if i == 5:
                t = time.time()
            k = rng.integers(0, len(m), 64)
            o.zero_grad()
            torch.nn.functional.binary_cross_entropy_with_logits(net(batch(x, at[k], beam[k], km[k], rng), torch.from_numpy(km[k, None])), y[k]).backward()
            o.step()
        print(sum(p.numel() for p in net.parameters()), "weights;", round(20 * 64 / (time.time() - t)), "examples a second")
        sys.exit()
    os.makedirs(out, exist_ok=True)
    passes = int(more[0]) if more else 15
    todo = [(folder, out, passes, f) for f in ([int(c) for c in more[1]] if len(more) > 1 else range(5))]
    with get_context("spawn").Pool(min(4, len(todo))) as p:
        r = p.map(one, todo, chunksize=1)
    json.dump(r, open(f"{out}/log.json", "w"))
    print(r)
