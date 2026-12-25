"""
How often would the closed days show an effect? Whole open spells are redrawn (as many as there will be closed ones); in each
set the giant storm is drawn anew by the fitted model, with the sign's effect set to a chosen odds ratio.

  python power.py [rounds] [times more sets]
"""
import sys
from multiprocessing import Pool

import numpy as np

import analyze as A
import clogit as C

Z = 1.96


def prepare(d, sign):
    d, X, y, s = C.ready(d, sign, A.BASE + A.TOOLS, A.CURVE)
    return X, y, s, np.unique(d.spell[y], return_inverse=True)[1], C.fit(X, y, s)[0]


def fitted(X, y, s, sp):
    b, U, I = C.fit(X, y, s)
    G = np.zeros((sp.max() + 1, X.shape[1]))
    np.add.at(G, sp, U)
    V, g = np.linalg.inv(I), len(G)
    return b[0], np.sqrt((V @ (G.T @ G) @ V)[0, 0] * g / (g - 1))


def one(a):
    (X, y, s, sp, b), (fb, fse), true, more, alpha, seed = a
    rnd = np.random.default_rng(seed)
    b = b.copy()
    b[0] = np.log(true)
    pick, rows, S, G = rnd.integers(0, sp.max() + 1, int((sp.max() + 1) * more)), [], [], []
    n = 0
    for j, g in enumerate(pick):
        for k in np.flatnonzero(sp == g):
            r = np.flatnonzero(s == k)
            rows.append(r), S.append(np.full(len(r), n)), G.append(j)
            n += 1
    r, S = np.concatenate(rows), np.concatenate(S)
    X = X[r]
    e = X @ b + rnd.gumbel(0, 1, len(r))
    m = np.full(n, -np.inf)
    np.maximum.at(m, S, e)
    bb, se = fitted(X, e == m[S], S, np.array(G))
    fake = rnd.normal(fb, fse)
    p_ok = bb / se > alpha
    return p_ok, p_ok and bb >= np.log(1.25), p_ok and bb >= np.log(1.25) and bb - fake > Z * np.hypot(se, fse), bb + Z * se < np.log(1.25)


if __name__ == "__main__":
    rounds, more = int(sys.argv[1]) if len(sys.argv) > 1 else 200, float(sys.argv[2]) if len(sys.argv) > 2 else 1.05
    _, d = A.load("open")
    with Pool(4) as p:
        for name, S in (("all sets", d["sets"]), ("no hail reported before", A.fresh(d["sets"]))):
            for k in ("rot", "mincc"):
                q = prepare(S, k)
                r = C.odds(d["fakes-mesh_t"], k, A.BASE + A.TOOLS, A.CURVE)
                fake = (0.0, r["se"] / np.sqrt(1 + more))  # the fakes of open and closed days together
                print(f"{name}, {k}: {q[1].sum()} sets, now {A.line(C.odds(S, k, A.BASE + A.TOOLS, A.CURVE))}", flush=True)
                for true in (1.0, 1.25, 1.35, 1.5, 1.8):
                    x = np.mean(p.map(one, [(q, fake, true, more, 2.24, i) for i in range(rounds)], chunksize=10), 0) * 100
                    print(f"   true {true}: p<.025 {x[0]:.0f}, and 1.25+ {x[1]:.0f}, and beats the fake {x[2]:.0f} | a clear no {x[3]:.0f}  of 100", flush=True)
