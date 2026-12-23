"""
Step B as amended: the official test samples of 2021 and 2022 through the network twice, with TorNet's input and with ours.

  python input_check.py <folder with TorNet's .nc files> <tornet.onnx> <folder with our scores of the same samples>

Our scores come from jobs.py, with a sample's file name as the cell's name and its middle as the cell's place.
"""
import glob
import json
import os
import sys
from multiprocessing import Pool

import numpy as np

import jobs


def theirs(a):
    from compare import sample
    from network import Network

    files, model = a
    net, out = Network(model), {}
    for f in files:
        try:
            x, _, middle, *_ = sample(f)
            out[os.path.basename(f)] = float(net(x[None], [middle - 30000])[0])
        except Exception as e:
            print(os.path.basename(f), type(e).__name__, file=sys.stderr)
    return out


def auc(y, p):
    from scipy.stats import rankdata

    n = y.sum()
    return (rankdata(p)[y].sum() - n * (n + 1) / 2) / (n * (~y).sum())


def average_precision(y, p):
    t = np.cumsum(y[np.argsort(-p, kind="stable")])
    hit = np.diff(np.r_[0, t]) > 0
    return (t / np.arange(1, len(y) + 1))[hit].mean()


def compare(a, b, y):
    rng = np.random.default_rng(1)
    d = []
    for _ in range(500):
        i = rng.integers(0, len(y), len(y))
        d.append((auc(y[i], a[i]), auc(y[i], b[i])))
    between = lambda x: [round(float(v), 3) for v in np.percentile(x, [5, 95])]
    d, r = np.array(d), lambda x: round(float(x), 4)
    return {
        "samples": len(y), "tornadic": int(y.sum()),
        "auc": {"tornet": r(auc(y, a)), "range": between(d[:, 0]), "ours": r(auc(y, b)), "ours_range": between(d[:, 1])},
        "average_precision": {"tornet": r(average_precision(y, a)), "ours": r(average_precision(y, b))},
        "mean_score_tornadic": {"tornet": r(a[y].mean()), "ours": r(b[y].mean())},
        "mean_score_other": {"tornet": r(a[~y].mean()), "ours": r(b[~y].mean())},
    }  # fmt: skip


if __name__ == "__main__":
    folder, model, scored = sys.argv[1:4]
    files = sorted(glob.glob(f"{folder}/**/*.nc", recursive=True))
    a, b = {}, {}
    with Pool(4) as p:
        for r in p.imap_unordered(theirs, [(files[i : i + 60], model) for i in range(0, len(files), 60)]):
            a |= r
    for r in jobs.scores(scored).values():
        if all(r.get("guided") or [0]):
            b |= r.get("scores", {})
    k = sorted(set(a) & set(b))
    a, b, y = np.array([a[n] for n in k]), np.array([b[n] for n in k]), np.array([n.startswith("TOR") for n in k])
    year = np.array([2000 + int(n[4:6]) for n in k])
    out = {"both": compare(a, b, y)} | {str(q): compare(a[year == q], b[year == q], y[year == q]) for q in np.unique(year)}
    json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "input-check.json"), "w"), indent=1)
    print(json.dumps(out, indent=1))
