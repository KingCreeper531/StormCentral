"""
Try 2 (TRY-2.md): the networks of one point, and what they say on the left-out folds. Network A of tornado-ahead (learn.py there), unchanged.

  RADAR=… python try2_learn.py <folder of try2_rows.py pack> <out> <processes> <point:seed>…       point: 8, 4, 2 (one of so many days) or 1 (all)

Every small point learns twice, each with its own full curve of step sizes: "same", as many steps as "all", in 25 parts; "own", 25 passes over its own
examples. try2_count.py takes the one with the lower loss on the left-out fold. "All" learns once, both are the same there.
"""
import json
import os
import sys
from multiprocessing import get_context

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.join(os.environ["RADAR"], "..", "tornado-ahead"))
PARTS, SIZE = int(os.environ.get("PARTS", 25)), 64


def days_of(days, point, seed):
    """Drawn by lot; the smaller draw lies within the larger one."""
    days = sorted(days)
    return set(np.array(days)[np.random.default_rng([2, seed]).permutation(len(days))[: round(len(days) / point)]])


def weights(m):
    import learn as A

    return A.weight(m.reset_index(drop=True))


def one(a):
    folder, out, how, point, seed, f = a
    to = f"{out}/{how}/{point}-{seed}-{f}"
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
    mine = days_of(open(f"{folder}/days.txt").read().split(), point, seed)
    away, left = m.day.map({d: apart(d, f) for d in m.day.unique()}).to_numpy(bool), m.day.map({d: fold(d) == f for d in m.day.unique()}).to_numpy(bool)
    every = m.learn.to_numpy() & away
    learn, stop, say = np.flatnonzero(every & m.day.isin(mine).to_numpy()), np.flatnonzero(m.learn.to_numpy() & left), np.flatnonzero(left)
    y, w = (m.y == 1).to_numpy(np.float32), np.zeros(len(m), np.float32)
    w[learn], w[stop] = weights(m.iloc[learn]), weights(m.iloc[stop])
    part = int(every.sum() if how == "same" else len(learn)) // SIZE
    net = A.network(18, q.shape[1]).to(memory_format=torch.channels_last)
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
            l = loss(net(A.batch(x, at[k], side[k], km[k], 3, rng), torch.from_numpy(q[k])) + torch.from_numpy(extra[k]), torch.from_numpy(y[k]), torch.from_numpy(w[k]))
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
    json.dump({"days": len(mine), "learned from": len(learn), "yes": int(y[learn].sum()), "steps": PARTS * part, "loss": log}, open(to + ".json", "w"))
    m.iloc[say][["day", "row"]].assign(T=ask(say)).to_parquet(to + ".part", index=False)
    os.rename(to + ".part", to + ".parquet")
    print(how, point, seed, f, "done, part", int(np.argmin(log)) + 1, flush=True)


if __name__ == "__main__":
    folder, out, n, *points = sys.argv[1:]
    for how in ("same", "own"):
        os.makedirs(f"{out}/{how}", exist_ok=True)
    todo = [(folder, out, how, *map(int, p.split(":")), f) for p in points for how in ("same", "own") for f in range(5) if how == "same" or not p.startswith("1:")]
    with get_context("spawn").Pool(int(n)) as p:
        p.map(one, todo, chunksize=1)
