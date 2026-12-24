"""Raw light to a finished picture: a little glow, a film's tone curve, grain, and the label that never goes away. develop.py raw W H out.png [seed]"""
import sys
import cv2
import matplotlib
import numpy as np
from PIL import Image, ImageDraw, ImageFont
FONT = matplotlib.get_data_path() + "/fonts/ttf/DejaVuSans"
LABEL = ["Computer picture. Measured: place, height, width, lean.", "Drawn in: cloud, dust, light, spin."]
def curve(x):
    return np.clip(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0, 1)
def develop(raw, seed=0, W=1920, H=1080, exposure=1.0):
    x = raw
    if x.shape[1] != W: x = cv2.resize(x, (W, H), interpolation=cv2.INTER_CUBIC)
    x = np.maximum(x, 0)
    x = x * .93 + cv2.GaussianBlur(x, (0, 0), W / 90) * .07
    yy, xx = np.mgrid[-1:1:H * 1j, -1:1:W * 1j]; x = x * (1 - .16 * (xx ** 2 + yy ** 2 * .6) ** 1.2)[..., None]
    x = curve(x * .92 * exposure) ** (1 / 2.2); l = x.mean(-1, keepdims=True); x = l + (x - l) * .97; x = x * .82 + (3 * x * x - 2 * x ** 3) * .18
    r = np.random.default_rng(seed); g = cv2.GaussianBlur(r.normal(0, 1, (H, W, 3)).astype(np.float32), (0, 0), .75); g = g * .45 + g.mean(-1, keepdims=True) * .9
    return np.clip((x + g * .022 * (1.15 - l)) * 255, 0, 255).astype(np.uint8)
def label(img):
    im = Image.fromarray(img); d = ImageDraw.Draw(im, "RGBA"); f = ImageFont.truetype(FONT + ".ttf", 21); w = max(d.textlength(s, font=f) for s in LABEL)
    d.rectangle((22, im.height - 84, 22 + w + 28, im.height - 20), fill=(0, 0, 0, 120))
    for i, s in enumerate(LABEL): d.text((36, im.height - 78 + i * 26), s, font=f, fill=(240, 240, 240, 255))
    return np.asarray(im)
if __name__ == "__main__":
    W, H = int(sys.argv[2]), int(sys.argv[3]); raw = np.fromfile(sys.argv[1], np.float32).reshape(H, W, 3)
    Image.fromarray(label(develop(raw, int(sys.argv[5]) if len(sys.argv) > 5 else 0))).save(sys.argv[4])
