import numpy as np
from later import ring, schedules, silent

E = [40, -78, 52, 12, 4, 0, 0, 0, None, 0]


def but(i, v):
    return [v if k == i else x for k, x in enumerate(E)]


def test_silent():
    assert silent([E], False, False) and silent([E, but(4, 9)], False, False)
    for x in (but(4, 10), but(4, None), but(6, 30), but(7, 0.5), but(8, 5), but(9, 1)):
        assert not silent([E, x], False, False)
    assert not silent([E], True, False) and not silent([E], False, True) and not silent([], False, False)


def test_ring():
    looks = {0: [(["A"], True)], 15: [(["A"], True), (["B"], False)], 30: [(["A"], False)]}
    assert ring(looks, [0, 15, 30, 45], 40) == 15
    assert ring(looks, [0, 15, 30, 45], 40, {"A"}) == 30
    assert ring(looks, [0, 15, 30, 45], 30, {"A"}) is None
    assert ring(looks, [0, 25], 40) is None


def test_looks():
    s = schedules(60, np.random.default_rng(1))["20 to 30 minutes"]
    assert s[0] == 0 and s[-1] >= 60 and all(20 <= b - a <= 30 for a, b in zip(s, s[1:]))
