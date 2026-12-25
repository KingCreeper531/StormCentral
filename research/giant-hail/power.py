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
    import final

    rounds = int(sys.argv[1]) if len(sys.argv) > 1 else 400
    d = final.load("open")[1]
    q = prepare(d["real"], "pair")
    r = C.odds(d["stronger"], "pair", A.BASE + A.TOOLS, A.CURVE)
    print("in 100 rounds: p below 0.05 and 1.25 or more | and beats 'just stronger' | a clear no")
    with Pool(4) as p:
        for name, more in (("closed days as drawn", 1.05), ("with 2026", 1.22), ("with 2026 and 2027", 1.4)):
            for true in (1.0, 1.25, 1.35, 1.5, 1.76):
                # The fakes of open and closed days together; they show nothing (1.0) here.
                x = np.mean(p.map(one, [(q, (0.0, r["se"] / np.sqrt(1 + more)), true, more, 1.96, i) for i in range(rounds)], chunksize=10), 0) * 100
                print(f"{name}, true {true}: {x[1]:.0f} | {x[2]:.0f} | {x[3]:.0f}", flush=True)
