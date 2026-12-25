"""PLAN.md's test on made-up rivers, before any real one: python3 made_up.py"""
import numpy as np
from crest import crests, numbers, right

rng = np.random.default_rng(7)
CLASSES = [50, 100, 250, 500, 1000, 2000]


def river(km2, lag, spread, bursts, n_storms, slip=0.0, alike=False):
    """Level of a river that answers each hour of rain with a rise and a fall whose crest comes `lag` hours after it (times exp of a normal, `spread`, per storm)."""
    hours = 24 * 12 * n_storms + 400
    level = np.full(hours, 1.0)
    rain = np.zeros(hours)
    true = []
    for s in range(n_storms):
        t0 = 300 + s * 288 + rng.integers(0, 60)
        my = lag * np.exp(rng.normal(0, spread))
        parts = np.zeros(80)
        for _ in range(bursts):
            at, wide, mm = rng.integers(0, 24 if bursts > 1 else 1), rng.uniform(1, 4), rng.gamma(4, 6)
            h = np.arange(80)
            parts += mm * np.exp(-((h - at - 3) ** 2) / (2 * wide**2)) / (wide * 2.5)
        rain[t0 : t0 + 80] += parts
        k = 3.0
        h = np.arange(1, 260)
        theta = my / k
        u = (h / my) ** k * np.exp(k - h / theta)
        u /= u.sum()
        out = np.convolve(parts, u)[:287]
        level[t0 + 1 : t0 + 1 + len(out)] += out**0.6
        true.append(my)
    level += rng.normal(0, slip, hours)
    return level, rain, np.array(true)


print("One river, its lag known: what the calculation finds (median of 60 storms; middle 8 of 10 as a multiple)")
for km2, lag in [(40, 2), (80, 5), (200, 10), (400, 18), (900, 30), (1800, 48)]:
    for spread, bursts in [(0, 1), (0, 3), (0.3, 1), (0.3, 3)]:
        level, rain, true = river(km2, lag, spread, bursts, 60, 0.01)
        got = [numbers(rain, i, b, km2) for i, b in crests(level, 1.3)]
        used = np.array([g["lag"] for g in got if g])
        print(f"{km2:5} km2 lag {lag:3} spread {spread} bursts {bursts}: found {len(used)} of 60, median {np.median(used):5.1f}, {np.quantile(used, .1)/np.median(used):.2f} to {np.quantile(used, .9)/np.median(used):.2f}, right {np.mean(right(used, np.median(used))):.2f}")

print("\nA country: 300 rivers. Own number from 12 storms, judged on 6 later ones, against the median of the size class")
for alike in (True, False):
    for spread in (0.15, 0.35):
        rows = []
        for g in range(300):
            c = rng.integers(0, 6)
            km2 = CLASSES[c]
            lag = 1.2 * km2**0.45 * (1 if alike else np.exp(rng.normal(0, 0.5)))
            level, rain, _ = river(km2, lag, spread, rng.integers(1, 3), 18, 0.01)
            got = [numbers(rain, i, b, km2) for i, b in crests(level, 1.3)]
            v = np.array([x["lag"] if x else np.nan for x in got])
            rows.append((c, v[:12], v[12:]))
        own = np.array([np.nanmedian(r[1]) for r in rows])
        cls = np.array([r[0] for r in rows])
        size = np.array([np.nanmedian(own[cls == c]) for c in range(6)])
        dealt = own.copy()
        for c in range(6):
            dealt[cls == c] = rng.permutation(own[cls == c])
        score = lambda num: np.nanmean([np.nanmean(np.where(np.isnan(r[2]), np.nan, right(r[2], x))) for r, x in zip(rows, num)])
        print(f"rivers of one size {'alike    ' if alike else 'different'} spread {spread}: own {score(own):.2f}, size {score(size[cls]):.2f}, dealt out {score(dealt):.2f}")
