"""Climate, scores and ranges of RULES.md."""
import datetime as dt
import numpy as np

D0 = dt.date(2000, 1, 1)
STEPS = [0, 0.02, 0.05, 0.10, 0.15, 0.30, 0.45, 1.01]


def climate(y, lat, lon, years, km=120, days=15):
    """How often there was a report, by day of the year (0 to 365) and point, smoothed. y: day x point from 2000 on."""
    n, c = np.zeros(366), np.zeros((366, y.shape[1]))
    for i in range(len(y)):
        d = D0 + dt.timedelta(i)
        if d.year in years:
            k = d.timetuple().tm_yday - 1
            n[k] += 1
            c[k] += y[i]
    away = np.abs(np.arange(366)[:, None] - np.arange(366))
    w = np.exp(-(np.minimum(away, 366 - away) ** 2) / 2 / days**2)
    c = (w @ c) / (w @ n)[:, None]
    p = np.radians(np.c_[lat, lon])
    dist = 6371 * np.arccos(np.clip(np.sin(p[:, None, 0]) * np.sin(p[None, :, 0]) + np.cos(p[:, None, 0]) * np.cos(p[None, :, 0]) * np.cos(p[:, None, 1] - p[None, :, 1]), -1, 1))
    g = np.exp(-(dist**2) / 2 / km**2)
    return np.clip(c @ (g / g.sum(1, keepdims=True)).T, 2e-4, 0.9)


def draws(n, block, times=2000, seed=1):
    """Which days, in whole blocks of so many that follow each other."""
    r = np.random.default_rng(seed)
    starts = r.integers(0, n, (times, -(-n // block)))
    return ((starts[:, :, None] + np.arange(block)) % n).reshape(times, -1)[:, :n]


def bss(p, ref, y, w, block):
    """Brier skill of p against ref with its 90 % range. p, ref, y: day x point; w: weight of the points."""
    a, b = ((p - y) ** 2 @ w), ((ref - y) ** 2 @ w)
    i = draws(len(a), block)
    s = 1 - a[i].sum(1) / b[i].sum(1)
    return 1 - a.sum() / b.sum(), *np.percentile(s, [5, 95])


def steps(p, y, w):
    """For each step: mean chance given, share that came true, points, days with one."""
    out = []
    W = np.broadcast_to(w, p.shape)
    for lo, hi in zip(STEPS, STEPS[1:]):
        m = (p >= lo) & (p < hi)
        if m.any(): out.append((lo, float((p * W)[m].sum() / W[m].sum()), float((y * W)[m].sum() / W[m].sum()), int(m.sum()), int(m.any(1).sum())))
    return out


def over(p, y, w, limit=0.15, block=2):
    """'15 % or more': mean chance given, share that came true with its range, share of the reports inside, days, points."""
    m = p >= limit
    said, hit, n = (np.where(m, p, 0) @ w), ((m & (y > 0)) @ w), (m @ w)
    i = draws(len(n), block)
    with np.errstate(all="ignore"): share = hit[i].sum(1) / n[i].sum(1)
    if not n.sum(): return None
    return said.sum() / n.sum(), hit.sum() / n.sum(), *np.nanpercentile(share, [5, 95]), hit.sum() / ((y > 0) @ w).sum(), int(m.any(1).sum()), int(m.sum())
