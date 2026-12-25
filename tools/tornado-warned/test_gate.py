"""The gate's count against the slow plain way, on made-up rows; and the couplet on a made-up vortex."""
import numpy as np
import pandas as pd

import gate as G


def test_pairs():
    r = np.random.default_rng(3)
    n = 400
    y = (r.random(n) < 0.3).astype(int)
    q = pd.DataFrame({"day": r.choice(["2023-05-01", "2023-05-09", "2024-03-02", "2024-06-01"], n), "id": r.integers(0, 40, n).astype(str), "t": r.integers(0, 20000, n).astype(float), "y": y, "who": np.where(y, r.integers(0, 30, n).astype(str), ""), "line": r.uniform(0.25, 0.6, n), "km": r.uniform(5, 150, n)})
    s = np.round(r.normal(size=n) + 0.5 * y, 1)
    p = G.Pairs(q)
    got = p(s)
    step = np.floor(np.log(q.line / (1 - q.line)) / 0.1).astype(int) * 10 + np.digitize(q.km, (60, 120))
    for times, want in ((np.ones(p.n), got[0]), (p.times[:, 7], got[1][7])):
        a = b = 0
        for i in np.flatnonzero(y):
            j = np.flatnonzero((y == 0) & (step == step[i]))
            w = p.w[j] * times[p.block[j]]
            if w.sum() > 0:
                v = p.w[i] * times[p.block[i]]
                a, b = a + v * (w * ((s[i] > s[j]) + 0.5 * (s[i] == s[j]))).sum() / w.sum(), b + v
        assert abs(100 * a / b - want) < 1e-3


def test_couplet():
    import read as R

    az, r = np.arange(60, 120, 0.5), np.arange(30, 70, 0.25)
    a = np.radians(az)[:, None]
    # Middle 50 km east; 20 m/s away on the right (south, greater azimuth), 20 towards on the left: cyclonic in the north.
    v = np.where(a > np.pi / 2, 20.0, -20.0) * np.ones((1, len(r)))
    L = [None, (az, r, v)]
    assert R.couplet(L, 50, 0) == 40 and R.couplet([None, (az, r, -v)], 50, 0) == 0


if __name__ == "__main__":
    test_pairs(), test_couplet(), print("ok")
