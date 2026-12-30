"""
Tries 3 and 4 (TRY-3-4.md): try2_learn.py's network, days, steps and choice of the part, point "all", with more aims from the same inner layer.
  RADAR=… python try3_learn.py <folder of pack, with aims.parquet> <out> <processes> <3|4>:<seed>…       3: T, R1, R2; 4: T, R1, R2, H
"""
import json
import os
import sys
from multiprocessing import get_context

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.join(os.environ["RADAR"], "..", "tornado-ahead"))
PARTS, SIZE = int(os.environ.get("PARTS", 25)), 64


def weights(m):
    import learn as A

    return A.weight(m.reset_index(drop=True))


def one(a):
    folder, out, which, seed, f = a
    to = f"{out}/{which}-{seed}-{f}"
    if os.path.exists(to + ".parquet"):
        return
    import torch

    import learn as A
    from pairs import apart, fold

    torch.set_num_threads(1)
    torch.manual_seed(100 * seed + f)
    m = pd.read_parquet(f"{folder}/rows.parquet")
    x = np.memmap(f"{folder}/looks.bin", np.uint8, "r").reshape(-1, 5, A.N, A.N)
    at = m[["l0", "l1", "l2"]].to_numpy()
    extra = A.draw(m, folder)  # by the chance the draw went by
    q, side, km = A.numbers(m.assign(first=m[f"f{f}"].clip(1e-5, 1 - 1e-5)), at), A.beam(m), ((m.km.to_numpy(float) - 75) / 40).astype(np.float32)
    away, left = m.day.map({d: apart(d, f) for d in m.day.unique()}).to_numpy(bool), m.day.map({d: fold(d) == f for d in m.day.unique()}).to_numpy(bool)
    learn, stop, say = np.flatnonzero(m.learn.to_numpy() & away), np.flatnonzero(m.learn.to_numpy() & left), np.flatnonzero(left)
    y, w = (m.y == 1).to_numpy(np.float32), np.zeros(len(m), np.float32)
    w[learn], w[stop] = weights(m.iloc[learn]), weights(m.iloc[stop])
    part = len(learn) // SIZE
    more = pd.read_parquet(f"{folder}/aims.parquet")[["r1", "r2", "h"][: which - 1]].to_numpy(np.float32, copy=True)
    assert len(more) == len(m)
    seen = np.isfinite(more)
    width = np.array([more[learn, c][seen[learn, c]].std() for c in (0, 1)], np.float32)
    more[:, :2] /= width
    more, seen = np.where(seen, more, 0), seen.astype(np.float32)
    net = A.network(18, q.shape[1])
    net.say[3] = torch.nn.Linear(32, which)
    forward = lambda x, q: net.say(torch.cat([net.see(x).amax((2, 3)), q], 1))
    net = net.to(memory_format=torch.channels_last)
    o = torch.optim.AdamW(net.parameters(), 1e-3, weight_decay=0.05)
    s = torch.optim.lr_scheduler.OneCycleLR(o, 2e-3, total_steps=PARTS * part)
    rng, wait = np.random.default_rng(100 * seed + f), np.zeros(0, int)
    loss = torch.nn.functional.binary_cross_entropy_with_logits
    best, log = np.inf, []
    ask = lambda k: A.predict(net, x, at[k], q[k], side[k], km[k], 3)
    for _ in range(PARTS):
        net.train()
        for _ in range(part):
            while len(wait) < SIZE:
                wait = np.r_[wait, rng.permutation(learn)]
            k, wait = wait[:SIZE], wait[SIZE:]
            o.zero_grad()
            z, g = forward(A.batch(x, at[k], side[k], km[k], 3, rng), torch.from_numpy(q[k])), torch.from_numpy(w[k])
            l = loss(z[:, 0] + torch.from_numpy(extra[k]), torch.from_numpy(y[k]), g)
            to_be, there = torch.from_numpy(more[k]), torch.from_numpy(seen[k]) * g[:, None]
            l = l + 0.25 * ((z[:, 1:3] - to_be[:, :2]) ** 2 * there[:, :2]).sum() / SIZE
            if which == 4:
                l = l + 0.25 * loss(z[:, 3], to_be[:, 2], there[:, 2], reduction="sum") / SIZE
            l.backward()
            o.step()
            s.step()
        z = ask(stop)
        v = float((w[stop] * (np.logaddexp(0, z + extra[stop]) - y[stop] * (z + extra[stop]))).sum() / w[stop].sum())
        log.append(round(v, 4))
        if v < best:
            best = v
            torch.save(net.state_dict(), to + ".pt")
    net.load_state_dict(torch.load(to + ".pt"))
    json.dump({"width": width.tolist(), "learned from": len(learn), "yes": int(y[learn].sum()), "steps": PARTS * part, "loss": log}, open(to + ".json", "w"))
    net.eval()
    with torch.no_grad():
        z = np.concatenate([forward(A.batch(x, at[k], side[k], km[k], 3), torch.from_numpy(q[k])).numpy() for k in np.array_split(say, len(say) // 256 + 1)])
    assert np.allclose(z[:, 0], ask(say), atol=1e-4)
    m.iloc[say][["day", "row"]].assign(**{c: z[:, i] for i, c in enumerate(("T", "r1", "r2", "h")[:which])}).to_parquet(to + ".part", index=False)
    os.rename(to + ".part", to + ".parquet")
    print(which, seed, f, "done, part", int(np.argmin(log)) + 1, flush=True)


if __name__ == "__main__":
    folder, out, n, *todo = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    todo = [(folder, out, *map(int, p.split(":")), f) for p in todo for f in range(5)]
    with get_context("spawn").Pool(int(n)) as p:
        p.map(one, todo, chunksize=1)
