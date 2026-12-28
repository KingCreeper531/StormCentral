#!/usr/bin/env python3
"""A small network on the pictures fields.py keeps around each place (low and mid rotation, rain, VIL; 32 by 32 points of 0.02°).

  python net.py learn <fields> <tables> <out.parquet>            needs torch; env SEED and DAYS as in learn.py, STEPS of learning,
                                                                PAST=1: also both rotations of the same track 8 and 16 minutes earlier
  python net.py blend <tables> <base.parquet> <out.parquet> [<net.parquet>…

learn: folds, thinning and the days' weights are learn.py's. Every batch holds a quarter of right places; the curve in "blend" puts
the chances right again. The number of steps is fixed beforehand, never picked by the held-out days.
blend: chance = curve(a + b * trees + c * network), all as log odds, fitted for each fold on the other folds' days, 3 days apart.
Places without a picture get a curve of their own from the trees alone. ONLY_TREES=1: the same curves without the network, to compare with.
EVERYTHING=1: writes every place, with the trees' chance and the network's log odds beside the blend.
"""
import datetime as dt
import json, os, shutil, sys, time

import numpy as np
import pandas as pd
import pyarrow.parquet as pq

import learn as L
import train as T

SHARE, BATCH = 0.08, 512
PAST = (8, 16) if os.environ.get("PAST") else ()  # minutes; no picture then: "nothing there"
META = ["_seen", "_lat", "_lon", "_east", "_north", "_track", "_y", "_lead", "_row"]


def days_in(tables):
    ds = sorted(f[:10] for f in os.listdir(tables) if f.endswith(".parquet"))
    return [d for d in ds if L.ONLY is None or d in L.ONLY]


def pictures(fields, tables, day, thin):
    """Row numbers, right or not, and the pictures of a day; thin: only the right rows and a few of the others."""
    t = pq.read_table(f"{tables}/{day}.parquet", columns=["_row", "_y", "_t", "_track"]).to_pandas()
    p = pq.read_table(f"{fields}/pictures-{day}.parquet", columns=["row", "picture"]).to_pandas()
    if PAST:
        old = t[["_row", "_t", "_track"]].merge(p, left_on="_row", right_on="row")
        old = {(a, b): c for a, b, c in zip(old._track, old._t, old.picture)}
    if thin:
        keep = t._y.to_numpy() | (np.random.default_rng(dt.date.fromisoformat(day).toordinal()).random(len(t)) < SHARE)
        t = t[keep]
    t = t.merge(p, left_on="_row", right_on="row")
    x = np.frombuffer(b"".join(t.picture), np.uint8).reshape(-1, 4, 32, 32)
    if PAST and len(t):
        none = b"\x64" * 2048
        was = [b"".join(old.get((a, b - 60 * m), none)[:2048] for m in PAST) for a, b in zip(t._track, t._t)]
        x = np.concatenate([x, np.frombuffer(b"".join(was), np.uint8).reshape(-1, 2 * len(PAST), 32, 32)], 1)
    elif PAST:
        x = np.zeros((0, 4 + 2 * len(PAST), 32, 32), np.uint8)
    return t._row.to_numpy(), t._y.to_numpy(), x


def ready(a):
    """Bytes of pictures → what the network takes in."""
    import torch

    n = 2 * len(PAST)
    mid, wide = torch.tensor([100, 100, 40, 5.0] + [100.0] * n).view(1, -1, 1, 1), torch.tensor([40, 40, 40, 20.0] + [40.0] * n).view(1, -1, 1, 1)
    return (torch.from_numpy(np.array(a)).float() - mid) / wide


def small():
    from torch import nn

    step = lambda a, b, s: [nn.Conv2d(a, b, 3, s, 1, bias=False), nn.BatchNorm2d(b), nn.ReLU()]
    return nn.Sequential(*step(4 + 2 * len(PAST), 16, 1), *step(16, 32, 2), *step(32, 48, 2), *step(48, 64, 2), nn.Flatten(), nn.Dropout(0.4), nn.Linear(64 * 16, 1))


def learn(fields, tables, out):
    import torch
    from torch import nn

    torch.set_num_threads(4)
    seed, steps = int(os.environ.get("SEED", 0)), int(os.environ.get("STEPS", 2500))
    ds = days_in(tables)
    w = L.weights(ds, os.path.dirname(os.path.abspath(tables)))
    got = []
    with open(out + ".x", "wb") as h:  # the pictures wait on disk: they don't fit in memory beside the loader
        for d in ds:
            _, right, p = pictures(fields, tables, d, True)
            h.write(p.tobytes())
            got.append(right)
    x, y = np.memmap(out + ".x", np.uint8, "r").reshape(-1, 4 + 2 * len(PAST), 32, 32), np.concatenate(got)
    who, z = np.repeat(ds, [len(g) for g in got]), np.repeat([w[d] for d in ds], [len(g) for g in got])
    print(len(ds), "days", x.shape, int(y.sum()), "right", flush=True)
    parts = []
    for f in range(5):
        torch.manual_seed(seed * 10 + f)
        r, a = np.random.default_rng(seed * 10 + f), time.time()
        may = np.isin(who, [d for d in ds if T.apart(d, f)])
        yes, no = np.flatnonzero(may & y), np.flatnonzero(may & ~y)
        chance = [np.cumsum(z[k]) / z[k].sum() for k in (yes, no)]
        m = small()
        o = torch.optim.AdamW(m.parameters(), 2e-3, weight_decay=0.05)
        rate = torch.optim.lr_scheduler.OneCycleLR(o, 4e-3, total_steps=steps)
        for _ in range(steps):
            k = np.concatenate([yes[np.searchsorted(chance[0], r.random(BATCH // 4)).clip(max=len(yes) - 1)], no[np.searchsorted(chance[1], r.random(BATCH * 3 // 4)).clip(max=len(no) - 1)]])
            b = np.pad(x[k], ((0, 0), (0, 0), (2, 2), (2, 2)), mode="edge")
            i, j = r.integers(0, 5, 2)  # moved by up to 2 points, so the exact middle isn't learned by heart
            s = m(ready(b[:, :, i : i + 32, j : j + 32]))[:, 0]
            loss = nn.functional.binary_cross_entropy_with_logits(s, torch.from_numpy(y[k]).float())
            o.zero_grad()
            loss.backward()
            o.step()
            rate.step()
        m.eval()
        if L.MODELS:
            torch.save(m.state_dict(), f"{L.MODELS}/net-{seed}-{f}.pt")
        with torch.no_grad():
            for d in ds:
                if T.fold(d) == f:
                    row, _, p = pictures(fields, tables, d, False)
                    s = [m(ready(p[k : k + 1024]))[:, 0].numpy() for k in range(0, len(p), 1024)]
                    parts.append(pd.DataFrame({"day": d, "row": row, "net": np.concatenate(s) if s else np.zeros(0, np.float32)}))
        print("fold", f, round(time.time() - a), "s, last loss", round(loss.item(), 3), flush=True)
    pd.concat(parts, ignore_index=True).to_parquet(out)
    os.remove(out + ".x")


def fit(x, y, w):
    c = np.zeros(x.shape[1])
    c[0], c[1] = np.log((w * y).sum() / (w * ~y).sum()), 0.5
    for _ in range(100):
        q = 1 / (1 + np.exp(-(x @ c).clip(-30, 30)))
        step = np.linalg.solve((x * (w * q * (1 - q))[:, None]).T @ x + 1e-6 * np.eye(len(c)), x.T @ (w * (y - q)))
        c = c + step.clip(-1, 1)
        if abs(step).max() < 1e-8:
            break
    return c


def blend(tables, base, out, nets):
    b = pd.read_parquet(base, columns=["day", "row", "score"])
    b["day"] = b.day.astype(str)
    key, ds, parts = ["day", "row"], days_in(tables), []
    w = L.weights(ds, os.path.dirname(os.path.abspath(tables)))
    n = [pd.read_parquet(f).set_index(key).net for f in nets]
    n = sum(n) / len(n) if n else None
    by, by_n = dict(list(b.groupby("day"))), dict(list(n.reset_index().groupby("day"))) if nets else {}
    for d in ds:
        t = pq.read_table(f"{tables}/{d}.parquet", columns=META)
        if t.num_rows:
            q = L.said(t, d, 0.001, w[d]).drop(columns="score")
            q = q.merge(by[d][["row", "score"]], on="row", how="left") if d in by else q.assign(score=np.nan)
            q = q.merge(by_n[d][["row", "net"]], on="row", how="left") if d in by_n else q.assign(net=np.nan)
            parts.append(q)
    q = pd.concat(parts, ignore_index=True)
    p = q.score.fillna(0.001).clip(1e-5, 1 - 1e-5).to_numpy()
    x = np.stack([np.ones(len(q)), np.log(p / (1 - p)), q.net.fillna(0).to_numpy(float)], 1)
    kept = {}
    has, y, z, new = q.net.notna().to_numpy(), q.y.to_numpy(bool), q.weight.to_numpy(), np.zeros(len(q))
    for f in range(5):
        here = q.day.map({d: T.fold(d) == f for d in ds}).to_numpy(bool)
        away = q.day.map({d: T.apart(d, f) for d in ds}).to_numpy(bool)
        for g, cols in ((has, 2 if os.environ.get("ONLY_TREES") else 3), (~has, 2)):
            if g.any():
                c = fit(x[away & g, :cols], y[away & g], z[away & g])
                new[here & g] = 1 / (1 + np.exp(-(x[here & g, :cols] @ c)))
                kept[f"{f} {'with' if g is has else 'without'}"] = list(c)
                print("fold", f, "with a picture" if g is has else "without one", c.round(2))
    q["score"] = new
    if L.MODELS:
        json.dump(kept, open(f"{L.MODELS}/curves.json", "w"))
    if os.environ.get("EVERYTHING"):  # every place with all three chances, for share.py
        q.assign(trees=p).to_parquet(out)
    else:
        q[q.score > 0.002].drop(columns="net").to_parquet(out)
    shutil.copy(base.replace(".parquet", ".days.json"), out.replace(".parquet", ".days.json"))


if __name__ == "__main__":
    if sys.argv[1] == "learn":
        learn(*sys.argv[2:5])
    else:
        blend(*sys.argv[2:5], sys.argv[5:])
