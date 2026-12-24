"""
The learned networks and the control on other moments.

  python score.py <learning folder> <networks> <folder with moments and looks>      → scores.parquet there
"""
import glob
import sys

import numpy as np

import learn as L


def control(m, at):
    """First chance, km, their squares and which looks there are: learned like the networks' examples, as a plain logistic line."""
    q = L.numbers(m, at)
    return np.c_[q, q[:, :2] ** 2]


if __name__ == "__main__":
    import torch
    from sklearn.linear_model import LogisticRegression

    learned, nets, folder = sys.argv[1:]
    torch.set_num_threads(4)
    a, _, at = L.moments(learned)
    line = LogisticRegression(C=1.0, max_iter=1000).fit(control(a, at), a.y == 1, sample_weight=L.weight(a))
    m, x, at = L.moments(folder)
    out = m.assign(control=line.decision_function(control(m, at)), looks=(at >= 0).sum(1))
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
