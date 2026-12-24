"""What the closed days can see for A, with every condition of the rules: made-up jumps and made-up tornadoes on the real open sets.
power.py SETS ROUNDS. The jump follows rotation, flash rate, size and the day, as fitted to the real jumps; the tornado follows rotation and flash rate,
as fitted to the real tornadoes, times the made-up effect of the jump. Whole five-day blocks are drawn until there are SETS tornado storms."""
import json
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd

import analyse as a
import stats

COV = a.ROT + ["rate"]


def logit(X, y, it=30):
    b = np.zeros(X.shape[1])
    for _ in range(it):
        p = 1 / (1 + np.exp(-np.clip(X @ b, -30, 30)))
        b += np.linalg.solve((X * (p * (1 - p))[:, None]).T @ X + np.eye(len(b)) * 1e-3, X.T @ (y - p) - 1e-3 * b)
    return b


def estimate(s, covs):
    """The jump's log odds ratio and what each block adds to it (for ranges without redrawing)."""
    s = s.sort_values(["k", "case"], ascending=[True, False])
    X, case, k = stats.prepare(s, ["jump"] + covs), s.case.values, pd.factorize(s.k)[0]
    b = stats.fit(X, case, k)
    at = np.r_[0, np.flatnonzero(np.diff(k)) + 1]
    e = np.exp(X @ b - np.maximum.reduceat(X @ b, at)[k])
    p = e / np.add.reduceat(e, at)[k]
    mu = np.add.reduceat(p[:, None] * X, at)
    H = (X * p[:, None]).T @ X - mu.T @ mu + np.eye(X.shape[1]) * 1e-3
    u = (X[case == 1] - mu) @ np.linalg.inv(H)[:, 0]
    return b[0], pd.Series(u).groupby(s.copy_no.values[case == 1]).sum()


def draw(job):
    true, target, seed = job
    rng = np.random.default_rng(seed)
    byblock = BLOCKS
    keys = list(byblock)
    rows, n, no = [], 0, []
    while n < target:
        b = keys[rng.integers(len(keys))]
        rows.append(byblock[b]); no.append(np.full(len(byblock[b]), len(rows)))
        n += NSETS[b]
    s = S0.iloc[np.concatenate(rows)].reset_index(drop=True)
    s["copy_no"] = np.concatenate(no)
    s["k"] = pd.factorize(s.copy_no.astype(str) + "/" + s.day + "/" + s.set.astype(str))[0]
    shift = rng.normal(0, 0.4, len(rows) + 1)[s.copy_no.values]
    s["jump"] = rng.random(len(s)) < 1 / (1 + np.exp(-(s.pj + shift)))
    g = s.pt0 + np.log(true) * s.jump + rng.gumbel(size=len(s))
    s["case"] = (g == g.groupby(s.k).transform("max")).astype(int)
    # The look-alikes are looked for in each set anew.
    t = s.assign(day=s.k.astype(str), set=0)
    l = a.alike(t)
    R, L, Rr, Lr = estimate(s, a.ROT), estimate(l, a.ROT), estimate(s, COV), estimate(l, COV)
    se = lambda x: np.sqrt((x**2).sum())
    top = s[s.case == 1].groupby("copy_no").size().idxmax()
    W = estimate(s[s.copy_no != top], a.ROT)
    fake = rng.normal(0, FAKE)  # the fake tornadoes: nothing, with the error the open days show, scaled
    over = lambda x, y: x[0] - y[0] - 1.96 * se(x[1].sub(y[1], fill_value=0)) > 0
    ok = {"p": abs(R[0]) / se(R[1]) > 2.5 and R[0] > 0, "1.3": R[0] >= np.log(1.3), "fake": R[0] - fake - 1.96 * np.hypot(se(R[1]), FAKE) > 0, "look-alikes": over(R, L), "biggest": W[0] - 1.96 * se(W[1]) > 0}
    itself = Rr[0] - 1.96 * se(Rr[1]) > 0 and over(Rr, Lr)
    return R[0], Rr[0], L[0], *ok.values(), all(ok.values()), all(ok.values()) and itself, R[0] + 1.96 * se(R[1]) < np.log(1.5)


D = pickle.load(open(f"{a.S.HERE}/data/sets-open.pkl", "rb"))
S0 = D["real"].sort_values(["day", "set", "case"], ascending=[True, True, False]).reset_index(drop=True)
X = np.c_[np.ones(len(S0)), stats.prepare(S0, ["age"] + a.ROT[:-1] + ["rate"])]
X[:, 1] /= X[:, 1].std()
S0["pj"] = X @ logit(X, S0.jump.values.astype(float))
Z = stats.prepare(S0, ["jump"] + COV)
b = stats.fit(Z, S0.case.values, pd.factorize(S0.day + "/" + S0.set.astype(str))[0])
S0["pt0"] = Z[:, 1:] @ b[1:]
BLOCKS = {k: np.asarray(v) for k, v in S0.groupby("block").indices.items()}
NSETS = S0[S0.case == 1].groupby("block").size().to_dict()

if __name__ == "__main__":
    target, rounds = int(sys.argv[1]), int(sys.argv[2])
    FAKE = 0.042 * np.sqrt(343 / target)
    names = ["p", "1.3", "fake", "look-alikes", "biggest", "YES", "YES and the jump itself", "hi<1.5"]
    print("| True | measured, beside rotation | beside the flash rate too | look-alikes | " + " | ".join(names) + " |\n|" + "---|" * (4 + len(names)))
    with ProcessPoolExecutor(int(sys.argv[3]) if len(sys.argv) > 3 else 3) as ex:
        for true in (1.0, 1.2, 1.3, 1.4, 1.5, 1.75, 2.0):
            r = np.array(list(ex.map(draw, [(true, target, 1000 * int(100 * true) + i) for i in range(rounds)])), float)
            print(f"| {true} | " + " | ".join(f"{np.exp(np.median(r[:, j])):.2f}" for j in range(3)) + " | " + " | ".join(f"{100 * r[:, j].mean():.0f}" for j in range(3, r.shape[1])) + " |", flush=True)
