"""python test_gate.py: made-up storms, once with something in the inner values and once without."""
import datetime as dt

import numpy as np

import pairs as P


def fold(d, n=5, block=14):
    return dt.date.fromisoformat(d).toordinal() // block % n


def apart(d, f, days=3):
    x = dt.date.fromisoformat(d)
    return all(fold(str(x + dt.timedelta(days=k))) != f for k in range(-days, days + 1))


def world(seed, one, change, n=6000):
    r = np.random.default_rng(seed)
    day = np.array([str(dt.date(2023, 1, 1) + dt.timedelta(days=int(k))) for k in r.integers(0, 400, n)])
    base = r.normal(-3, 1, n)
    hid, grow = r.normal(size=n), r.normal(size=n)
    y = r.random(n) < 1 / (1 + np.exp(-(base + one * hid + change * grow)))
    mix = r.normal(size=(2, 256))
    s = r.normal(size=(n, 4, 257)) * 0.7
    for k in range(4):
        s[:, k, :256] += np.outer(hid - (grow * k / 3), mix[0]) + 0
    return s, r.integers(1, 5, n), y, np.ones(n), base, day


def run(seed, one, change):
    s, have, y, w, base, day = world(seed, one, change)
    t0 = min(map(dt.date.fromisoformat, day)).toordinal()
    b = np.array([(dt.date.fromisoformat(d).toordinal() - t0) // P.BLOCK for d in day])
    out = {}
    for way in "AB":
        add = P.additions(s, have, y, w, base, day, way, fold, apart, log=lambda *a: None)
        one_, many = P.counted(P.wins(base, add, y, w, b), P.drawn(b.max() + 1, draws=1000))
        out[way] = one_, *np.percentile(many, [0.5, 99.5])
    return out


# The number itself: every tornadic row beaten, tied or winning.
b, y = np.array([0.0, 0.05, 0.05, 5.0]), np.array([True, False, False, False])
assert P.share(P.wins(b, np.array([1.0, 0, 2, 9]), y, np.ones(4), np.zeros(4, int)), np.ones((1, 1)))[0] == 50
assert P.share(P.wins(b, np.array([1.0, 0, 1, 9]), y, np.ones(4), np.zeros(4, int)), np.ones((1, 1)))[0] == 75
nothing = [run(k, 0, 0) for k in range(4)]
print("nothing in it:", nothing)
assert all(abs(q[w][0] - 50) < 6 for q in nothing for w in "AB")
x = run(9, 0.7, 0)
print("something in one scan:", x)
assert x["A"][0] > 58
x = run(10, 0, 0.9)
print("something in the change:", x)
assert x["B"][0] > x["A"][0] + 3 and x["B"][0] > 58
print("fine")
