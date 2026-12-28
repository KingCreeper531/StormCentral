"""The calculation of PLAN.md on plain arrays: crests of one gauge, and the hours from the heaviest rain to each."""
import numpy as np

HOUR0 = np.datetime64("1980-01-01T00", "h")


def crests(level, floor, *, side=72, before=96, after=6, gap=3, dropped=None):
    """Hours (index) of the crests at or above `floor`, each with the hour its rise begins. `level`: hourly, NaN where missing.
    `dropped`: a list that takes (hour, why) of the crests thrown out by a gap or as a slip."""
    n = len(level)
    out = []
    high = np.flatnonzero(level >= floor)
    if not len(high):
        return out
    # Runs above the floor, joined when closer than `side`: a crest is the highest within `side` hours on both sides.
    done = -1
    for i in high:
        if i <= done or i - before < 0 or i + after >= n:
            continue
        a, b = max(0, i - side), min(n, i + side + 1)
        w = level[a:b]
        if level[i] < np.nanmax(w) or np.flatnonzero(w == np.nanmax(w))[0] + a != i:
            continue
        done = i
        span = level[i - before : i + after + 1]
        miss = np.isnan(span)
        if miss.any():
            edge = np.flatnonzero(np.diff(np.concatenate([[0], miss.astype(int), [0]])))
            if (edge[1::2] - edge[::2]).max() > gap:
                if dropped is not None:
                    dropped.append((int(i), "gap"))
                continue
        past = level[i - before : i + 1]
        low = np.nanmin(past)
        rise = level[i] - low
        if rise <= 0:
            continue
        side_by = np.nanmax([level[i - 1], level[i + 1]]) if not (np.isnan(level[i - 1]) and np.isnan(level[i + 1])) else np.nan
        if not np.isnan(side_by) and level[i] - side_by > rise / 2:
            if dropped is not None:
                dropped.append((int(i), "slip"))
            continue
        begin = i - before + np.flatnonzero(past <= low + 0.2 * rise)[-1]
        out.append((int(i), int(begin)))
    return out


def lead(km2):
    return 6 if km2 <= 100 else 12 if km2 <= 500 else 24


def numbers(rain, i, begin, km2, least=10.0):
    """`rain[k]`: what fell in the hour that ends at k. The hours from the middle of the heaviest 3 to the crest, and from the middle of all of it; None without 10 mm."""
    a = begin - lead(km2) + 1
    r = rain[a : i + 1]
    if len(r) < 3 or np.isnan(r).any() or r.sum() < least:
        return None
    three = np.convolve(r, np.ones(3), "valid")
    k = int(np.argmax(three))
    # The hours k, k+1, k+2 end at a+k … a+k+2: their middle is a+k+0.5.
    lag = i - (a + k + 0.5)
    middle = i - (a + (r * np.arange(len(r))).sum() / r.sum() - 0.5)
    return {"lag": max(0.5, lag), "mid": max(0.5, middle), "sum": float(r.sum()), "three": float(three[k]), "long": int((r >= 0.5).sum())}


def right(lag, number):
    return abs(lag - number) <= np.maximum(2.0, number / 3)
