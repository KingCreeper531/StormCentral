"""Pictures to a film, with the label always there and the measurements at the end. cut.py folder W H out.mp4 [one picture number: only that, as png]"""
import subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from develop import FONT, develop, label
from shots import FPS, TOTAL, pose
D, W, H, OUT = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
FADE = 456  # the measurements come in here, 2.8 s before the end
M = np.loadtxt("shape.txt")
def spot(k, P):  # where a place in the air is in the picture
    c, a, fov = pose(k); f = (a - c) / np.linalg.norm(a - c); r = np.cross(f, [0, 0, 1]); r /= np.linalg.norm(r); u = np.cross(r, f); v = np.array(P) - c; s = 960 / np.tan(np.radians(fov / 2)) / (v @ f); return 960 + (v @ r) * s, 540 - (v @ u) * s, r
def titles(img, k):
    q = min(max((k - FADE) / 15, 0), 1)
    if q <= 0: return img
    im = Image.fromarray(img).convert("RGBA"); lay = Image.new("RGBA", im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(lay); big, small = ImageFont.truetype(FONT + "-Bold.ttf", 34), ImageFont.truetype(FONT + ".ttf", 23); al = int(255 * q); w = (245, 245, 245, al)
    def say(x, y, a, b):
        for t, f, dy in ((a, big, -20), (b, small, 16)): d.text((x, y + dy), t, font=f, fill=w, anchor="lm", stroke_width=2, stroke_fill=(0, 0, 0, al // 2))
    for z, a, b in ((786, "430 ft wide (130 m)", "about 2,580 ft up, likely 320 to 530 ft"), (483, "210 ft wide (63 m)", "about 1,590 ft up, likely 150 to 260 ft")):
        i = abs(M[:, 0] - z).argmin(); _, _, r = spot(k, [0, 0, 0]); h, R, x, y = M[i]; e = [spot(k, np.array([x, y, h]) + s * r * R)[:2] for s in (-1, 1)]
        for p in e: d.line((p[0], p[1] - 12, p[0], p[1] + 12), fill=w, width=2)
        d.line((*e[0], *e[1]), fill=w, width=2); d.line((*e[1], 1190, e[1][1]), fill=(245, 245, 245, al // 2), width=1); say(1205, e[1][1], a, b)
    d.text((1880, 1002), "Andover, Kansas, April 29, 2022", font=small, fill=w, anchor="rm", stroke_width=2, stroke_fill=(0, 0, 0, al // 2))
    d.text((1880, 1034), "Measured from one camera and the surveyed track.", font=small, fill=w, anchor="rm", stroke_width=2, stroke_fill=(0, 0, 0, al // 2))
    d.text((1880, 1062), "If that film runs at real speed, sizes are about half.", font=small, fill=w, anchor="rm", stroke_width=2, stroke_fill=(0, 0, 0, al // 2))
    return np.asarray(Image.alpha_composite(im, lay).convert("RGB"))
def picture(k):
    raw = np.fromfile(f"{D}/{k:04d}.raw", np.float32).reshape(H, W, 3); return titles(label(develop(raw, k)), k)
if __name__ == "__main__":
    if len(sys.argv) > 5: Image.fromarray(picture(int(sys.argv[5]))).save(OUT); sys.exit()
    from multiprocessing import Pool
    p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1920x1080", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-pix_fmt", "yuv420p", "-crf", "21", "-movflags", "+faststart", OUT], stdin=subprocess.PIPE)
    with Pool(4) as pool:
        for x in pool.imap(picture, range(TOTAL), 4): p.stdin.write(x.tobytes())
    p.stdin.close(); p.wait()
