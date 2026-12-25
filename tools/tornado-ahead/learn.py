"""
Learns the networks of GATE.md: A (three looks), B (the newest alone), each five times, without one fold of 2020 to 2022.

  python learn.py <folder with moments, looks> <A, B or AB> <out folder> [passes] [folds, all]     one process a fold, one thread each
"""
import glob
import json
import os
import sys
from multiprocessing import get_context

import numpy as np
import pandas as pd

N, OUT, READY_S = 72, 64, 55
lab = lambda x: np.log(x / (1 - x))


def moments(folder):
    """The moments whose newest look was there in time, and where their looks lie: rows, looks (memory-mapped), index of moments × 3 (-1: none)."""
    m = pd.read_parquet(f"{folder}/moments.parquet")
    files = sorted(glob.glob(f"{folder}/?.bin"))
    maps, begin, at = [], 0, np.full((len(m), 3), -1)
    az = np.full(len(m), np.nan)
    aim = {(c[0], c[1]): c[2] for j in json.load(open(f"{folder}/jobs.json")) for c in j["cells"]}
    late = 0
    for f in files:
        b = np.memmap(f, np.uint8, "r")
        b = b[: len(b) // (5 * N * N) * 5 * N * N].reshape(-1, 5, N, N)
        for l in open(f[:-3] + "jsonl"):
            if not l.endswith("\n"):
                continue
            r = json.loads(l)
            for n, j, k in r.get("looks", []):
                if r["end"] is None or r["end"] + READY_S > m.t.iloc[n]:
                    late += j == 0
                    continue
                at[n, j] = begin + k
                if j == 0:
                    az[n] = aim[n, 0]
        maps.append(b)
        begin += len(b)
    x = np.concatenate(maps)
    ok = at[:, 0] >= 0
    print(f"{ok.sum()} of {len(m)} moments, {late} newest looks came too late, {(at[ok] >= 0).all(1).sum()} have all three", flush=True)
    m = m.assign(az=az)[ok].reset_index(drop=True)
    return m, x, at[ok]


def numbers(m, at):
    """What goes in beside the pictures: first chance, km to the radar, and which looks there are."""
    return np.c_[(lab(m["first"].to_numpy(float)) + 2.5), (m.km.to_numpy(float) - 75) / 40, at[:, 1] >= 0, at[:, 2] >= 0].astype(np.float32)


def beam(m):
    """Direction from the radar, seen from the storm's motion: ahead, right."""
    v = np.hypot(m.east, m.north).to_numpy()
    e, n = np.where(v > 1, m.east / np.maximum(v, 1e-6), 0), np.where(v > 1, m.north / np.maximum(v, 1e-6), 1)
    a = np.radians(m.az.to_numpy())
    return np.c_[np.sin(a) * e + np.cos(a) * n, np.sin(a) * n - np.cos(a) * e].astype(np.float32)


def network(channels, more, w=24):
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
            import torch

            return self.say(torch.cat([self.see(x).amax((2, 3)), q], 1))[:, 0]

    return Net()


def batch(x, at, side, km, looks, rng=None):
    """Bytes → the network's layers, 64 × 64; with rng moved and turned a little."""
    import torch
    import torch.nn.functional as F

    n = len(at)
    z = torch.from_numpy(x[np.maximum(at[:, :looks], 0)].astype(np.float32))
    gone = (z == 0) | torch.from_numpy(at[:, :looks] < 0)[:, :, None, None, None]
    z = (z - 128) / 64
    # No echo, no wind, calm air, rain: a hole must not look like a sign.
    empty = torch.tensor([-2.0, 0, -0.5, -0.5, 1.7])[None, None, :, None, None]
    z = torch.where(gone, empty.expand_as(z), z).reshape(n, -1, N, N)
    a = np.zeros(n) if rng is None else np.radians(rng.uniform(-15, 15, n))
    d = np.zeros((2, n)) if rng is None else rng.uniform(-2, 2, (2, n)) * 2 / N
    c, s, k = np.cos(a), np.sin(a), OUT / N
    # A point at (column u, row v) of the new picture is looked up at the turned and moved place of the old one.
    t = torch.from_numpy(np.stack([np.stack([k * c, -k * s, d[0]], 1), np.stack([k * s, k * c, d[1]], 1)], 1).astype(np.float32))
    z = F.grid_sample(z, F.affine_grid(t, (n, z.shape[1], OUT, OUT), align_corners=False), align_corners=False, padding_mode="border")
    # The beam turns with the picture: the new picture's axes are the old ones turned by a.
    up, right = side[:, 0] * c - side[:, 1] * -s, side[:, 1] * c - side[:, 0] * s
    e = torch.from_numpy(np.stack([up, right, km], 1).astype(np.float32))[:, :, None, None].expand(n, 3, OUT, OUT)
    return torch.cat([z, e], 1).to(memory_format=torch.channels_last)


def weight(m):
    """Every tornado once, every ordinary storm and half hour once, as in the gate; both sides together the same."""
    key = np.where(m.y == 1, m.who.astype(str), m.day + "/" + m.storm.astype(str) + "/" + (m.t // 1800).astype(int).astype(str))
    w = 1 / pd.Series(key).groupby(key).transform("size").to_numpy()
    y = (m.y == 1).to_numpy()
    return np.where(y, w / w[y].sum(), w / w[~y].sum()) * len(m) / 2


def draw(m, folder):
    """
    Ordinary half hours were taken unevenly (share.py). A fixed term, added while learning only, takes that up: what the
    network itself says is then the odds as in life, but for a constant. The examples and their weights stay as they are.
    """
    low, high = json.load(open(f"{folder}/share.json"))
    return -np.log(np.where(m["first"] < 0.05, low, high)).astype(np.float32)


def one(a):
    folder, way, out, passes, f = a
    import torch

    import base as B

    torch.set_num_threads(1)
    torch.manual_seed(f)
    m, x, at = moments(folder)
    looks = 3 if way == "A" else 1
    q, side, km = numbers(m, at), beam(m), ((m.km.to_numpy(float) - 75) / 40).astype(np.float32)
    if way == "B":
        q = q[:, :2]
    extra = draw(m, folder)
    y, w = (m.y == 1).to_numpy(np.float32), weight(m)
    left = np.array([B.fold(d) == f for d in m.day])
    may = np.array([B.apart(d, f) for d in m.day])
    learn = np.flatnonzero(may)
    net = network(5 * looks + 3, q.shape[1]).to(memory_format=torch.channels_last)
    size = 64
    steps = passes * (len(learn) // size)
    o = torch.optim.AdamW(net.parameters(), 1e-3, weight_decay=0.05)
    s = torch.optim.lr_scheduler.OneCycleLR(o, 2e-3, total_steps=steps)
    rng = np.random.default_rng(f)
    loss = torch.nn.functional.binary_cross_entropy_with_logits
    best, log = (np.inf, 0), []
    ask = lambda k: predict(net, x, at[k], q[k], side[k], km[k], looks)
    for e in range(passes):
        net.train()
        for k in np.array_split(rng.permutation(learn)[: len(learn) // size * size], len(learn) // size):
            o.zero_grad()
            l = loss(net(batch(x, at[k], side[k], km[k], looks, rng), torch.from_numpy(q[k])) + torch.from_numpy(extra[k]), torch.from_numpy(y[k]), torch.from_numpy(w[k].astype(np.float32)))
            l.backward()
            o.step()
            s.step()
        z = ask(np.flatnonzero(left))
        v = float((w[left] * (np.logaddexp(0, z + extra[left]) - y[left] * (z + extra[left]))).sum() / w[left].sum())
        log.append(round(v, 4))
        if v < best[0]:
            best = v, e
            torch.save(net.state_dict(), f"{out}/{way}{f}.pt")
            held = z
        print(way, f, "pass", e, round(v, 4), flush=True)
    m[left][["day", "storm", "t", "y", "who", "first", "km"]].assign(score=held).to_parquet(f"{out}/{way}{f}-left.parquet")
    return f, best, log


def predict(net, x, at, q, side, km, looks):
    import torch

    net.eval()
    with torch.no_grad():
        return np.concatenate([net(batch(x, at[i : i + 256], side[i : i + 256], km[i : i + 256], looks), torch.from_numpy(q[i : i + 256])).numpy() for i in range(0, len(at), 256)]).astype(float)


if __name__ == "__main__":
    folder, way, out, *more = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    passes = int(more[0]) if more else 25
    folds = [int(c) for c in more[1]] if len(more) > 1 else range(5)
    todo = [(folder, w, out, passes, f) for w in way for f in folds]
    with get_context("spawn").Pool(min(4, len(todo))) as p:
        r = p.map(one, todo, chunksize=1)
    json.dump(r, open(f"{out}/{way}.json", "w"))
    print(r)
