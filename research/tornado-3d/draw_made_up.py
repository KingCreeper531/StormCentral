"""One picture of the test: what five made-up phones see, and the made-up tornado next to what was rebuilt from them."""
import sys
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from made_up_pictures import brightness
from made_up_tornado import BASE, F1X, film, make_tornado, model, score, solve, true_axis, true_radius

BLUE, INK, SOFT, GRAY, PAGE = "#257de0", "#191919", "#666666", "#cfcfcf", "#ffffff"
seed, sky = int(sys.argv[1]), "haze"
o = {**BASE, "pixels": sky}
rng = np.random.default_rng(seed)
T = make_tornado(rng)
cams = film(rng, T, o)
g, C, cov = solve(cams, o, true_axis(T, np.array([0.0]), 0)[0] + rng.normal(0, 500, 2))
s = score(T, g, cov)
print({k: round(float(v), 2) for k, v in s.items()})

plt.rcParams.update({"font.size": 9, "text.color": INK, "axes.labelcolor": SOFT, "xtick.color": SOFT, "ytick.color": SOFT, "font.family": "DejaVu Sans"})
fig = plt.figure(figsize=(11, 8), facecolor=PAGE)
fig.text(0.05, 0.965, "MADE-UP tornado, filmed by five MADE-UP phones, and rebuilt from their pictures", fontsize=14, weight="bold", va="top")
fig.text(0.05, 0.925, "Drawn haze, three known things on the ground per phone, position 10 m, compass 10 degrees and clock 1 s off. Blue dots: the outline read from the picture.", color=SOFT, va="top")
for i, c in enumerate(cams):
    ax = fig.add_axes([0.05 + i * 0.183, 0.62, 0.173, 0.25])
    cam, tc = c["true"], c["obs"][2]
    u, v = np.meshgrid(np.linspace(-960, 960, 240), np.linspace(-800, 540, 168))
    p, grain = brightness(rng, T, cam, tc[0] - cam[7], u, v, sky)
    p = p + rng.normal(0, grain, p.shape)
    horizon = np.tan(cam[1]) * F1X * np.exp(cam[3])
    p[v > horizon - 6 - 5 * np.sin(u / 37) - 4 * np.sin(u / 13)] = 0.12
    ax.imshow(p, cmap="gray", vmin=0, vmax=0.85, extent=[-960, 960, 540, -800], aspect="auto")
    for e in (tc[2], tc[3]): ax.plot(e, tc[1], "o", ms=3, color="#84b9f3", mew=0)
    ax.set_xticks([]); ax.set_yticks([])
    d = np.hypot(*(cam[4:6] - T["base"])) / 1000
    ax.set_title(f"Made-up phone {i + 1}, {d:.1f} km away", fontsize=8.5, color=SOFT)

t = 0.0
z = np.linspace(0, T["top"], 80)
A, R = true_axis(T, z, t), true_radius(T, z, t)
a, r, h = model(g, t)
low = min((c["true"][6] + np.hypot(*(c["true"][4:6] - T["base"])) * np.tan(c["true"][1] - np.arctan(c["obs"][2][1][0] / (F1X * np.exp(c["true"][3]))))) for c in cams)
base = A[0]
for k, (i, name) in enumerate(((0, "Seen from the south"), (1, "Seen from the west"))):
    ax = fig.add_axes([0.07 + k * 0.32, 0.09, 0.26, 0.44], facecolor=PAGE)
    q = 1 if i == 0 else -1
    ax.fill_betweenx(z, q * (A[:, i] - base[i]) - R, q * (A[:, i] - base[i]) + R, color=GRAY, lw=0, label="the made-up tornado")
    for sgn in (-1, 1):
        x = q * (a[:, i] - base[i]) + sgn * r
        zz = np.linspace(0, h[-1], 300); xx = np.interp(zz, h, x)
        high = 0.92 * h[-1]  # above this the funnel melts into the cloud and nobody read its outline
        for part, look, label in ((np.where((zz >= low) & (zz <= high), xx, np.nan), "-", "rebuilt from the pictures"),
                                  (np.where((zz < low) | (zz > high), xx, np.nan), (0, (1.5, 1.5)), "filled in: nobody could see it")):
            ax.plot(part, zz, color=BLUE, lw=2, ls=look, label=label if sgn > 0 else None)
    ax.set_title(name, loc="left", fontsize=10, weight="bold"); ax.set_xlabel("metres"); ax.set_ylim(0, T["top"] * 1.12); ax.set_aspect("equal", "datalim")
    if k == 0: ax.set_ylabel("metres above the ground")
    ax.grid(color="#e6e6e6", lw=0.6); ax.set_axisbelow(True)
    for sp in ("top", "right"): ax.spines[sp].set_visible(False)
    if k == 1: ax.legend(frameon=False, fontsize=9, loc="upper left", bbox_to_anchor=(1.03, 1.0))
fig.text(0.70, 0.36, f"How far off in this one scene\n\nplace on the ground   {s['position']:.0f} m\nwidth, worst height   {s['width'] * 100:.0f} %\nheight   {s['height_m']:.0f} m of {T['top']:.0f} m\nlean   {s['tilt']:.1f} degrees", va="top", fontsize=10, linespacing=1.5)
fig.text(0.70, 0.10, "Nothing here is a real tornado.", color=SOFT)
fig.savefig("results/made-up-tornado.png", dpi=130, facecolor=PAGE)
