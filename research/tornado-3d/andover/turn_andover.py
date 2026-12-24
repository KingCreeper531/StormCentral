"""
A turning video of one moment of a REAL tornado (Andover, Kansas, 29 April 2022), measured from one fixed camera and the
surveyed track. Usage: turn_andover.py folder out.mp4 [frame.png]. The folder holds what the other steps made: meas.npz,
cam0.npy, foot175.npy, track.npy and ground.png (USGS aerial picture, 1300 m each way from the foot). With frame.png the
camera's own picture is shown; without it only the outline that was traced from it.
"""
import subprocess, sys
import cv2
import matplotlib
import numpy as np
from PIL import Image, ImageDraw, ImageFont

D, OUT = sys.argv[1], sys.argv[2]
PIC = Image.open(sys.argv[3]).convert("RGB") if len(sys.argv) > 3 else None
W, H, FPS, SECONDS = 1920, 1080, 30, 13
FEET = np.arange(0, 3001, 500)
m = np.load(D + "/meas.npz")["175"]  # low, middle, high; per row: height, width, sideways
cam, foot, track = np.load(D + "/cam0.npy"), np.median(np.load(D + "/foot175.npy"), 0), np.load(D + "/track.npy")
dist = np.hypot(*(foot - cam[:2]))
look_az = np.arctan2(*(foot - cam[:2]))
right = np.array([np.cos(look_az), -np.sin(look_az)])  # to the right in the camera's picture
h, w, side = m[1].T
o = np.argsort(h)
h, w, side = h[o], w[o], side[o]
Z = np.linspace(h[0], h[-1], 34)
ax, rad = np.outer(np.interp(Z, h, side), right), np.interp(Z, h, w) / 2
ang = np.linspace(0, 2 * np.pi, 73)
ring = lambda c, r, z: np.stack([c[0] + r * np.cos(ang), c[1] + r * np.sin(ang), np.full(73, z)], -1)
TUBE = np.stack([ring(a, r, z) for a, r, z in zip(ax, rad, Z)])
low = [ring(ax[0] * z / Z[0], rad[0], z) for z in np.arange(10, Z[0] - 15, 45)]
high = [ring(ax[-1], rad[-1] * (1 + (z - Z[-1]) / 500), z) for z in np.arange(Z[-1] + 45, Z[-1] + 190, 45)]
SCALE, X0, Y0, EL = 0.68, 1290, 800, np.radians(24)
g = cv2.cvtColor(cv2.imread(D + "/ground.png"), cv2.COLOR_BGR2RGB)
gs = g.shape[0] / 2600
fonts = matplotlib.get_data_path() + "/fonts/ttf/DejaVuSans"
font = lambda n, b="": ImageFont.truetype(f"{fonts}{b}.ttf", n)


def look(P, t):
    c, s = np.cos(t), np.sin(t)
    x, d = P[..., 0] * c + P[..., 1] * s, -P[..., 0] * s + P[..., 1] * c
    return np.stack([X0 + x * SCALE, Y0 - (P[..., 2] * np.cos(EL) + d * np.sin(EL)) * SCALE], -1), d


def lines(img, P, t, color, wide, dash=False):
    q = np.round(look(P, t)[0] * 16).astype(np.int32)
    for i in range(0, len(q) - 1, 4 if dash else 1):
        cv2.line(img, tuple(map(int, q[i])), tuple(map(int, q[min(i + (2 if dash else 1), len(q) - 1)])), color, wide, cv2.LINE_AA, 4)


def frame(k):
    t = -look_az + np.pi + 0.35 + 2 * np.pi * k / (FPS * SECONDS)
    img = np.full((H, W, 3), (25, 25, 25), np.uint8)
    corner = np.array([[-700, 700, 0], [700, 700, 0], [700, -700, 0], [-700, -700, 0]], float)
    src = np.float32([[(1300 + p[0]) * gs, (1300 - p[1]) * gs] for p in corner])
    M = cv2.getPerspectiveTransform(src, np.float32(look(corner, t)[0]))
    mask = cv2.warpPerspective(np.full(g.shape[:2], 255, np.uint8), M, (W, H))
    poly = np.zeros((H, W), np.uint8)
    cv2.fillConvexPoly(poly, np.round(look(corner, t)[0]).astype(np.int32), 255)
    a = (np.minimum(mask, poly) / 255.0)[..., None]
    img = (img * (1 - a) + cv2.warpPerspective(g, M, (W, H), flags=cv2.INTER_AREA) * 0.62 * a).astype(np.uint8)
    p = track - foot
    p = p[(np.abs(p) < 700).all(1)]
    lines(img, np.c_[p, np.full(len(p), 2.0)][::3], t, (244, 114, 48), 4)
    back = -np.array([np.sin(look_az), np.cos(look_az)])
    lines(img, np.array([[0, 0, 3], [*(back * 690), 3]]), t, (239, 239, 239), 2)
    for z in FEET * 0.3048:  # a measuring pole
        q = look(np.array([[*(right * 460), z]]), t)[0][0]
        cv2.line(img, (int(q[0]) - 8, int(q[1])), (int(q[0]) + 8, int(q[1])), (239, 239, 239), 2, cv2.LINE_AA)
    lines(img, np.array([[*(right * 460), 0], [*(right * 460), 3000 * 0.3048]]), t, (239, 239, 239), 2)
    for r in low + high: lines(img, r, t, (204, 227, 253), 2, True)
    xy, deep = look(TUBE, t)
    F = []
    for i in range(len(TUBE) - 1):
        for j in range(72):
            n = np.cross(TUBE[i, j + 1] - TUBE[i, j], TUBE[i + 1, j] - TUBE[i, j]); n /= np.linalg.norm(n) + 1e-9
            nx, ny = n[0] * np.cos(t) + n[1] * np.sin(t), -n[0] * np.sin(t) + n[1] * np.cos(t)
            F.append((deep[i, j], xy[[i, i, i + 1, i + 1], [j, j + 1, j + 1, j]], np.clip(0.62 - 0.35 * nx - 0.4 * ny, 0.25, 1.05)))
    for _, q, light in sorted(F, key=lambda f: -f[0]):
        cv2.fillConvexPoly(img, np.round(q * 16).astype(np.int32), [float(min(255, light * c)) for c in (215, 218, 224)], cv2.LINE_AA, 4)
    im = Image.fromarray(img)
    d = ImageDraw.Draw(im)
    for z in FEET * 0.3048:
        q = look(np.array([[*(right * 460), z]]), t)[0][0]
        d.text((q[0] + 14, q[1]), f"{z / 0.3048:,.0f} ft", font=font(20), fill="#efefef", anchor="lm")
    q = look(np.array([[*(back * 740), 0]]), t)[0][0]
    d.text(q, "to the camera", font=font(20), fill="#efefef", anchor="mm")
    d.rectangle((0, 0, 640, H), fill="#191919")
    d.text((40, 36), "Andover, Kansas", font=font(36, "-Bold"), fill="#efefef")
    d.text((40, 84), "A test: a real tornado, April 29, 2022", font=font(26), fill="#efefef")
    box = (40, 140, 600, 540)
    if PIC is not None:
        im.paste(PIC.resize((560, 400), Image.LANCZOS), box[:2])
        d.text((40, 550), "Camera: City of Andover, City Hall", font=font(18), fill="#9c9c9c")
    else:
        d.rectangle(box, outline="#666666")
        f = 0.44
        for s in (-1, 1): d.line([(320 + (a + s * b / 2) * f, 525 - z * f) for z, a, b in zip(h, side, w)], fill="#6aabf1", width=4)
        d.line([(40, 525), (600, 525)], fill="#666666", width=2)
        d.text((40, 550), "Funnel's edge, traced from the City of Andover's camera", font=font(18), fill="#9c9c9c")
    hi, lo = m[2], m[0]
    y = 600
    ft = lambda v: f"{round(v / 0.3048, -1):,.0f}"
    size = lambda i: f"{ft(m[1][i, 1])} ft ({ft(lo[i, 1])} to {ft(hi[i, 1])}), {m[1][i, 1]:.0f} m"
    for a, b in (("Distance from the camera", f"{dist / 1609:.1f} miles (1.3 to 1.9), {dist / 1000:.1f} km"),
                 (f"Width about {ft(m[1][0, 0])} ft up, the highest part seen", size(0)),
                 (f"Width about {ft(m[1][6, 0])} ft up", size(6)),
                 ("Seen from", f"{ft(h[0])} ft up to {ft(h[-1])} ft or more")):
        d.text((40, y), a, font=font(20), fill="#9c9c9c"); d.text((40, y + 25), b, font=font(24, "-Bold"), fill="#efefef"); y += 72
    for i, s in enumerate(("Measured: place, height, width and sideways lean,", "from one camera and the surveyed track (orange).", "Assumed: that it's round, and no lean towards or",
                           "away from the camera. Only one side was filmed.", "Dashed: filled in, no funnel edge was seen there.", "If the film runs at real speed, sizes are about half.")):
        d.text((40, 905 + i * 26), s, font=font(19), fill="#cfcfcf")
    d.text((W - 20, H - 18), "Aerial picture: USGS (before the storm). Track: National Weather Service", font=font(16), fill="#9c9c9c", anchor="rm")
    return np.asarray(im)


if __name__ == "__main__":
    from multiprocessing import Pool
    Image.fromarray(frame(40)).save(OUT.replace(".mp4", ".png"))
    out = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "25", "-movflags", "+faststart", OUT], stdin=subprocess.PIPE)
    with Pool(4) as p:
        for f in p.imap(frame, range(FPS * SECONDS), 6): out.stdin.write(f.tobytes())
    out.stdin.close()
    out.wait()
