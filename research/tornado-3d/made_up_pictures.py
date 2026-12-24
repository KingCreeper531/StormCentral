"""
MADE-UP pictures of the made-up tornado, and reading its outline back from their pixels: haze, rain, noise, uneven sky,
a soft edge and a dust skirt. A whole picture is only drawn to look at; the test draws the rows it reads.
"""
import numpy as np
from made_up_tornado import F1X, rotation, true_axis, true_radius

# How far one can see (km; dark things fade into the sky), grain in the picture, and how uneven the sky behind is.
SKY = {"clear": (40, 0.01, 0.04), "haze": (12, 0.015, 0.08), "rain": (7, 0.03, 0.12), "heavy rain": (4, 0.05, 0.15)}


def dark(T, cam, t, u, v):
    """How much of the light behind each pixel the funnel and its dust take away (0 to 1)."""
    f = F1X * np.exp(cam[3])
    R = rotation(*cam[:3])
    ray = np.stack([u / f, v / f, np.ones_like(u)], -1) @ R
    ray /= np.linalg.norm(ray, axis=-1, keepdims=True)
    c = true_axis(T, np.array([T["top"] / 2]), t)[0] - cam[4:6]
    mid = np.hypot(*c)
    reach = 2.5 * T["r1"] + T["top"] * np.hypot(*T["lean"]) / 2 + 150
    s = np.linspace(max(mid - reach, 50), mid + reach, 90)
    P = cam[4:7] + ray[..., None, :] * (s[:, None] / np.maximum(np.hypot(ray[..., 0], ray[..., 1]), 0.05)[..., None, None])
    z = P[..., 2]
    grid = np.linspace(0, T["top"], 80)
    ax = true_axis(T, grid, t)
    dx, dy = P[..., 0] - np.interp(z, grid, ax[:, 0]), P[..., 1] - np.interp(z, grid, ax[:, 1])
    rho, a = np.hypot(dx, dy), np.arctan2(dy, dx)
    r = np.interp(z, grid, true_radius(T, grid, t)) * (1 + T["oval"] * np.cos(2 * (a - T["spin"] * t)))
    r = r * (1 + 0.03 * np.sin(3 * (a - T["spin"] * t) + z / 60))  # bands winding up it
    step = s[1] - s[0]
    inside = z > 0  # it goes on into the cloud
    fun = inside / (1 + np.exp(np.clip((rho - r) / 8, -30, 30)))
    wide = np.interp(z, grid, true_radius(T, grid, t)) * T["skirt_wide"]
    dust = inside * 0.4 / (1 + np.exp(np.clip((rho - wide) / 25, -30, 30))) / (1 + np.exp(np.clip((z - T["skirt"] * 0.8) / 15, -30, 30)))
    return 1 - np.exp(-(fun * 0.03 + dust * 0.02).sum(-1) * step)


def brightness(rng, T, cam, t, u, v, sky):
    see, grain, uneven = SKY[sky]
    D = np.hypot(*(true_axis(T, np.array([T["top"] / 2]), t)[0] - cam[4:6])) / 1000
    x = u / 960
    k = rng.normal(0, uneven, 3)
    back = 0.6 * (1 + k[0] * x + k[1] * np.sin(3 * x + k[2] * 40)) * (1 + 0.1 * v / 540)
    return back * (1 - 0.65 * dark(T, cam, t, u, v) * np.exp(-3.9 * D / see)), grain


def read_outline(rng, T, cam, t, rows, left, right, sky):
    """In every row: where the darkness is half of what it is in the middle. Not a number where it can't be told."""
    L, R = np.full(len(rows), np.nan), np.full(len(rows), np.nan)
    for i, (y, a, b) in enumerate(zip(rows, left, right)):
        w = b - a
        # Somebody has drawn a rough box round the funnel; it's off by up to a fifth of the width.
        lo, hi = a - 0.8 * w + rng.normal(0, 0.1) * w, b + 0.8 * w + rng.normal(0, 0.1) * w
        u = np.linspace(lo, hi, 160)
        p, grain = brightness(rng, T, cam, t, u, np.full_like(u, y), sky)
        p = p + rng.normal(0, grain, 160) / np.sqrt(3)  # three rows together
        p = np.convolve(np.pad(p, 2, "edge"), np.ones(5) / 5, "valid")
        x = np.linspace(-1, 1, 160)
        out = np.abs(x) > 0.72
        bg = np.polyval(np.polyfit(x[out], p[out], 1), x)
        d = 1 - p / bg
        full = np.median(d[np.abs(x) < 0.15])
        if full < 4 * max(np.std(d[out]), 0.004):
            continue
        under = d < full / 2
        lefts, rights = np.flatnonzero(under[:80]), np.flatnonzero(under[80:])
        if len(lefts) and len(rights):
            L[i], R[i] = u[lefts[-1]], u[80 + rights[0]]
    return L, R
