"""
The control, how well both guess the warning on left-out days, and the gate's scores. No tornado is read here.

  python score.py control <learning folder> <networks>      learns the control → control.pkl; prints both on left-out days
  python score.py growth - <gate folder>                    the simple opponent alone → growth.parquet
  python score.py gate <networks> <gate folder>             → scores.parquet (needs <gate folder>/a/scores-a.parquet from old_a.py)
"""
import pickle
import sys

import numpy as np
import pandas as pd

import learn as L
import base as B


def numbers(m, info):
    """What the network doesn't get, because forecasters steer it: times between the looks, volumes in the last hour, tilts, fold speed; and the distance."""
    end = info[:, :, 0]
    return np.c_[end[:, 0:1] - end[:, 1:], m.t.to_numpy()[:, None] - end[:, :1], m.volumes_hour, info[:, 0, 1:4], info[:, 3, 1:4], m.km]


def growth(info):
    """The simple opponent: the couplet's difference in the newest look less the middle of those about 16 and 24 minutes older."""
    dv = info[:, :, 5]
    return dv[:, 0] - (dv[:, 2] + dv[:, 3]) / 2


def auc(y, s, w):
    o = np.argsort(s, kind="stable")
    y, w = y[o], w[o]
    n = np.cumsum(w * (y == 0))
    return 100 * (w * (y == 1) * (n)).sum() / (w * (y == 1)).sum() / n[-1]


def shown(name, m, s, w):
    """In how many of 100 pairs the moment with a warning has the higher number, within the same range of path 1's chance."""
    out = []
    for k in (np.ones(len(m), bool), m.out_s.to_numpy() < 0, m.out_s.to_numpy() >= 0):
        z, n = 0.0, 0.0
        for v in range(1, 5):
            q = (m.level == v).to_numpy() & ((m.y == 0).to_numpy() | k)
            y = m.y.to_numpy()[q]
            z, n = z + y.sum() * auc(y, s[q], np.ones(q.sum())), n + y.sum()
        out.append(z / n)
    print(f"{name:10s} all {out[0]:.1f}, before the warning was out {out[1]:.1f}, while it was {out[2]:.1f}", flush=True)


if __name__ == "__main__":
    what, a, b = sys.argv[1:]
    if what == "control":
        from sklearn.ensemble import HistGradientBoostingClassifier as Trees

        m, _, _, _, info = L.read(a)
        x, w, y = numbers(m, info), L.weight(m), m.y.to_numpy()
        fold = np.array([B.fold(d) for d in m.day])
        held, models = np.zeros(len(m)), []
        for f in range(5):
            may = np.array([B.apart(d, f) for d in m.day]) & (w > 0)
            t = Trees(max_iter=150, learning_rate=0.05, max_leaf_nodes=8, min_samples_leaf=50, random_state=f).fit(x[may], y[may], w[may])
            held[fold == f] = t.decision_function(x[fold == f])
            models.append(t)
        pickle.dump(models, open(f"{b}/control.pkl", "wb"))
        shown("control", m, held, w)
        left = pd.concat([pd.read_parquet(f"{b}/{f}-left.parquet") for f in range(5)])
        shown("network", left, left.score.to_numpy(), left.w.to_numpy())
        q = left.merge(m.assign(control=held)[["day", "storm", "t", "control"]], on=["day", "storm", "t"], validate="1:1")
        print("they go together:", round(q.score.corr(q.control, method="spearman"), 2))
        q["third"] = pd.qcut(q.control, 3, labels=False)
        for k in range(3):
            shown(f"network, control's third {k + 1}", q[q.third == k], q[q.third == k].score.to_numpy(), q[q.third == k].w.to_numpy())
    elif what == "growth":
        # The opponent alone needs no network: → growth.parquet
        m, *_, info = L.read(b)
        m.assign(growth=growth(info), last=info[:, 0, 5])[["day", "id", "t", "growth", "last"]].to_parquet(f"{b}/growth.parquet")
        print(len(m), "rows")
    else:
        import torch

        torch.set_num_threads(4)
        m, x, at, beam, info = L.read(b)
        z = []
        for f in range(5):
            net = L.network(4 * L.LAYERS + 3, 1)
            net.load_state_dict(torch.load(f"{a}/{f}.pt"))
            z.append(L.predict(net, x, at, beam, L.scaled(m)))
        m["growth"] = growth(info)
        m["W"] = np.mean(z, 0)
        m["control"] = np.mean([t.decision_function(numbers(m, info)) for t in pickle.load(open(f"{a}/control.pkl", "rb"))], 0)
        old = pd.read_parquet(f"{b}/a/scores-a.parquet")
        m = m[["day", "id", "t", "W", "control", "growth"]].merge(old, on=["day", "id", "t"], how="outer", validate="1:1")
        m.to_parquet(f"{b}/scores.parquet")
        print(len(m), "rows;", m.notna().mean().round(3).to_dict())
