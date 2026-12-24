"""
The gate's number (GATE.md): at nearly the same chance of net-line, in how many of 100 pairs is the score higher for the storm with a tornado to come?

  python gate.py power                          what the gate can see, with made-up scores on the real rows
  python gate.py count <folder with scores.parquet>
"""
import sys

import numpy as np
import pandas as pd

import pairs as P


def weights(q):
    """Every tornado weighs the same, and so does every ordinary storm and half hour."""
    half = q.t // 1800
    key = np.where(q.y == 1, "t" + q.who.astype(str), q.day + "/" + q.storm.astype(str) + "/" + half.astype(int).astype(str))
    return 1 / pd.Series(key).groupby(key).transform("size").to_numpy()


def blocks(q):
    b = pd.to_datetime(q.day).map(lambda d: d.toordinal() // P.BLOCK)
    return np.unique(b, return_inverse=True)[1]


def number(q, score, times=None, same_day=False):
    y, b, day = (q.y == 1).to_numpy(), blocks(q), q.day.to_numpy()
    need = (lambda i, j: day[j] == day[i]) if same_day else None
    parts = P.wins(q.base.to_numpy(), np.asarray(score, float), y, weights(q), b, need)
    return P.counted(parts, P.drawn(b.max() + 1) if times is None else times)


def without_big(q, k=3):
    n = q[q.y == 1].groupby("day").who.nunique().sort_values(ascending=False)
    return q[~q.day.isin(n.index[:k])], list(n.index[:k])


def say(name, q, s):
    one, many = number(q, s)
    v = np.percentile(many, [0.5, 5, 95, 99.5])
    print(f"{name}: {one:.1f}  90% {v[1]:.1f} to {v[2]:.1f}  99% {v[0]:.1f} to {v[3]:.1f}")
    return one, many


def power():
    import gate_rows

    q = gate_rows.rows()
    q = q[q.y != -1].reset_index(drop=True)
    storm = pd.factorize(q.day + "/" + q.storm.astype(str))[0]
    r = np.random.default_rng(2)
    print(len(q), "rows,", int((q.y == 1).sum()), "yes; three biggest days", without_big(q)[1])
    for shift in (0, 0.18, 0.25, 0.35, 0.5):
        got, low = [], []
        for _ in range(40):
            # Half of a score belongs to the storm, half to the moment.
            z = (r.normal(size=storm.max() + 1)[storm] + r.normal(size=len(q))) / 2**0.5 + shift * (q.y == 1)
            one, many = number(q, z, P.drawn(blocks(q).max() + 1, draws=2000))
            got.append(one)
            low.append(np.percentile(many, 0.5))
        got, low = np.array(got), np.array(low)
        print(f"  true lead {shift}: middle {np.median(got):.1f}, 99% range reaches {np.median(got - low):.1f} below, passes 55 and range {np.mean((got >= 55) & (low > 50)) * 100:.0f} of 100")


if __name__ == "__main__":
    if sys.argv[1] == "power":
        power()
