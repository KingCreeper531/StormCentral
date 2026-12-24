"""A turning video of the MADE-UP tornado next to what was rebuilt from made-up phones. Usage: turn_made_up.py scene out.mp4 [still.png]"""
import subprocess, sys
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import matplotlib
from made_up_tornado import BASE, F1X, film, make_tornado, model, score, solve, true_axis, true_radius

W, H, FPS, SECONDS = 1920, 1080, 30, 12
o = {**BASE, "pixels": "haze"}
rng = np.random.default_rng(int(sys.argv[1]))
T = make_tornado(rng)
cams = film(rng, T, o)
g, C, cov = solve(cams, o, true_axis(T, np.array([0.0]), 0)[0] + rng.normal(0, 500, 2))
s = score(T, g, cov)
print({k: round(float(v), 2) for k, v in s.items()})
zero = true_axis(T, np.array([0.0]), 0)[0]  # both are drawn around the same spot on the ground
ang = np.linspace(0, 2 * np.pi, 73)


def rings(z, axis, radius):
    return np.stack([axis[:, None, 0] - zero[0] + radius * np.cos(ang), axis[:, None, 1] - zero[1] + radius * np.sin(ang), np.repeat(z[:, None], 73, 1)], -1)


z = np.linspace(0, T["top"], 46)
TRUE = rings(z, true_axis(T, z, 0), true_radius(T, z, 0, ang))
a, r, h = model(g, 0.0)
zr = np.linspace(0, h[-1], 46)
MADE = rings(zr, np.stack([np.interp(zr, h, a[:, i]) for i in (0, 1)], -1), np.interp(zr, h, r)[:, None])
# The lowest height any phone saw, and where the funnel melts into the cloud.
low = min(c["true"][6] + np.hypot(*(c["true"][4:6] - T["base"])) * np.tan(c["true"][1] - np.arctan(c["obs"][2][1][0] / (F1X * np.exp(c["true"][3])))) for c in cams)
SEEN = (zr >= low) & (zr <= 0.92 * h[-1])
reach = max(np.abs(TRUE[..., :2]).max(), np.abs(MADE[..., :2]).max())
SCALE = min(590 / T["top"], 400 / reach)
fonts = matplotlib.get_data_path() + "/fonts/ttf/DejaVuSans"
font = lambda n, b="": ImageFont.truetype(f"{fonts}{b}.ttf", n)


def look(P, turn, x0):
    c, q = np.cos(turn), np.sin(turn)
    side, deep = P[..., 0] * c + P[..., 1] * q, -P[..., 0] * q + P[..., 1] * c
    e = np.radians(14)
    return np.stack([x0 + side * SCALE, 850 - (P[..., 2] * np.cos(e) + deep * np.sin(e)) * SCALE], -1), deep


def tube(img, P, turn, x0, color, seen):
    xy, deep = look(P, turn, x0)
    faces = []
    for i in range(len(P) - 1):
        if not (seen[i] and seen[i + 1]): continue
        for j in range(72):
            n = np.cross(P[i, j + 1] - P[i, j], P[i + 1, j] - P[i, j])
            n = n / (np.linalg.norm(n) + 1e-9)
            c, q = np.cos(turn), np.sin(turn)
            nx, ny = n[0] * c + n[1] * q, -n[0] * q + n[1] * c
            light = np.clip(0.55 - 0.35 * nx - 0.45 * ny + 0.1 * n[2], 0.2, 1.1)
            faces.append((deep[i:i + 2, j:j + 2].mean(), xy[[i, i, i + 1, i + 1], [j, j + 1, j + 1, j]], light))
    for _, p, light in sorted(faces, key=lambda f: -f[0]):
        cv2.fillConvexPoly(img, np.round(p * 16).astype(np.int32), [float(min(255, k * light)) for k in color], cv2.LINE_AA, 4)
    unseen = [i for i in range(len(P)) if not seen[i]]
    for i in unseen[::2]:
        for j in range(0, 72, 4):  # dashed rings where nobody could see
            cv2.line(img, *(tuple(int(v) for v in np.round(xy[i, k] * 16)) for k in (j, j + 2)), (204, 227, 253), 2, cv2.LINE_AA, 4)


def frame(k):
    turn = 2 * np.pi * k / (FPS * SECONDS)
    img = np.full((H, W, 3), (24, 25, 27), np.uint8)
    for x0 in (510, 1410):
        for d in range(100, int(reach) + 200, 100):
            ring = np.stack([d * np.cos(ang), d * np.sin(ang), 0 * ang], -1)
            cv2.polylines(img, [np.round(look(ring, turn, x0)[0] * 16).astype(np.int32)], False, (62, 64, 66), 1, cv2.LINE_AA, 4)
        n = look(np.array([[0, 0, 0], [0, reach + 80, 0]]), turn, x0)[0]
        cv2.line(img, *(tuple(int(v) for v in np.round(p * 16)) for p in n), (110, 112, 115), 2, cv2.LINE_AA, 4)
    tube(img, TRUE, turn, 510, (205, 205, 205), np.ones(46, bool))
    tube(img, MADE, turn, 1410, (80, 160, 255), SEEN)
    im = Image.fromarray(img)
    d = ImageDraw.Draw(im)
    for x0 in (510, 1410):
        p = look(np.array([[0, reach + 130, 0]]), turn, x0)[0][0]
        d.text(p, "N", font=font(24), fill="#9c9c9c", anchor="mm")
    d.text((960, 48), "MADE-UP TEST TORNADO, not a real one", font=font(40, "-Bold"), fill="#efefef", anchor="mm")
    d.text((510, 112), "The made-up tornado", font=font(30, "-Bold"), fill="#efefef", anchor="mm")
    d.text((1410, 112), "Rebuilt from 5 made-up phones", font=font(30, "-Bold"), fill="#efefef", anchor="mm")
    d.text((1410, 152), "dashed rings: filled in, nobody could see it", font=font(22), fill="#9c9c9c", anchor="mm")
    d.text((510, 152), "rings on the ground: 100 m apart", font=font(22), fill="#9c9c9c", anchor="mm")
    d.text((960, 995), f"Off in this scene:  place {s['position']:.0f} m   |   height {s['height_m']:.0f} m of {T['top']:.0f} m   |   width up to {max(s['width30_m'], s['width50_m'], s['width80_m']):.0f} m ({s['width'] * 100:.0f} %)   |   lean {s['tilt']:.0f}°", font=font(28), fill="#efefef", anchor="mm")
    d.text((960, 1043), "Usual miss in 120 made-up scenes like this: place 21 m, more than 41 m in one of ten", font=font(22), fill="#9c9c9c", anchor="mm")
    return np.asarray(im)


if __name__ == "__main__":
    from multiprocessing import Pool
    if len(sys.argv) > 3: Image.fromarray(frame(45)).save(sys.argv[3])
    out = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", sys.argv[2]], stdin=subprocess.PIPE)
    with Pool(4) as p:
        for f in p.imap(frame, range(FPS * SECONDS), 6): out.stdin.write(f.tobytes())
    out.stdin.close()
    out.wait()
