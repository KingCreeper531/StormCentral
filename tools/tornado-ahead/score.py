"""
The learned networks and the control on other moments.

  python score.py line <learning folder> <networks>                    the control, learned → <networks>/control.json
  python score.py <networks> <folder with moments and looks>           → scores.parquet there; no truth is needed or read
"""
import glob
import json
import sys

import numpy as np

import learn as L
import pairs as P


def control(m, at):
    """First chance, km, their squares and which looks there are: learned like the networks' examples, as a plain logistic line."""
    q = L.numbers(m, at)
    return np.c_[q, q[:, :2] ** 2]


if __name__ == "__main__":
    import torch

    torch.set_num_threads(4)
    if sys.argv[1] == "line":
        a, _, at = L.moments(sys.argv[2])
        # The draw's fixed term goes in while learning, as for the networks; path 1's own small regression does that.
        w = P.logit_fit(control(a, at), (a.y == 1).to_numpy(float), L.weight(a), L.draw(a, sys.argv[2]).astype(float), 1.0)
        json.dump(w.tolist(), open(f"{sys.argv[3]}/control.json", "w"))
        raise SystemExit
    nets, folder = sys.argv[1:]
    w = np.array(json.load(open(f"{nets}/control.json")))
    m, x, at = L.moments(folder)
    old = np.array(json.load(open(f"{nets}/control-old.json")))  # the control as it was first learned, without the draw's term
    out = m.assign(control=control(m, at) @ w[:-1] + w[-1], control_old=control(m, at) @ old[:-1] + old[-1], looks=(at >= 0).sum(1))
    q, side, km = L.numbers(m, at), L.beam(m), ((m.km.to_numpy(float) - 75) / 40).astype(np.float32)
    for way, looks, n in (("A", 3, 4), ("B", 1, 2)):
        files = sorted(glob.glob(f"{nets}/{way}?.pt"))
        if len(files) != 5:
            raise SystemExit(f"{len(files)} networks of {way} instead of 5")
        z = []
        for f in files:
            net = L.network(5 * looks + 3, n)
            net.load_state_dict(torch.load(f))
            z.append(L.predict(net, x, at, q[:, :n], side, km, looks))
        out[way] = np.mean(z, 0)
    out.to_parquet(f"{folder}/scores.parquet")
    print(len(out), "moments scored")
