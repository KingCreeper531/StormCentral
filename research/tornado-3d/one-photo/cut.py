"""The raw pictures to a film that always says what it is, and the photo beside our picture from the same place.
cut.py photo.json film out.mp4   |   cut.py photo.json beside out.jpg [picture number]"""
import json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from glob import glob
import numpy as np, cv2, matplotlib
from PIL import Image, ImageDraw, ImageFont
from develop import develop, meter
S = json.load(open(sys.argv[1])); W, H = 1280, 720; files = sorted(glob("r/*.raw")); raw = lambda k: np.fromfile(files[k], np.float32).reshape(H, W, 3)
font = lambda s, b="": ImageFont.truetype(matplotlib.get_data_path() + f"/fonts/ttf/DejaVuSans{b}.ttf", s)
def label(im, big, small):
    d = ImageDraw.Draw(im, "RGBA"); f, g = font(22, "-Bold"), font(17); w = max(d.textlength(big, font=f), d.textlength(small, font=g)); y = im.height - 78
    d.rectangle((16, y, 40 + w, y + 62), fill=(0, 0, 0, 150)); d.text((28, y + 6), big, font=f, fill=(250, 250, 250)); d.text((28, y + 35), small, font=g, fill=(225, 225, 225)); return im
OURS = ("Computer picture made from one photo", "The photo shows one side only. Everything else is a guess, made round.")
if sys.argv[2] == "beside":
    k = int(sys.argv[4]) if len(sys.argv) > 4 else 0; x = raw(k); a = label(Image.fromarray(develop(x, meter(x), k)), *OURS); p = cv2.cvtColor(cv2.imread(S["photo"]), cv2.COLOR_BGR2RGB); h = round(p.shape[0] * W / p.shape[1])
    p = label(Image.fromarray(cv2.resize(p, (W, h), interpolation=cv2.INTER_CUBIC)[(h - H) // 2:][:H]), "The photo", S.get("credit", S["about"].split(";")[0])); s = Image.new("RGB", (W, 2 * H + 10), (20, 20, 20)); s.paste(p, (0, 0)); s.paste(a, (0, H + 10)); s.save(sys.argv[3], quality=92); sys.exit()
with ThreadPoolExecutor(4) as pool:
    e = np.log(list(pool.map(lambda k: meter(raw(k)), range(len(files))))); q = np.exp(-.5 * (np.arange(-36, 37) / 14) ** 2); e = np.exp(np.convolve(np.pad(e, 36, mode="edge"), q / q.sum(), "valid")) # the camera opens and closes slowly
    p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "24", "-i", "-", "-c:v", "libx264", "-preset", "slow", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", sys.argv[3]], stdin=subprocess.PIPE)
    for i in range(0, len(files), 8):
        for im in pool.map(lambda k: label(Image.fromarray(develop(raw(k), e[k], k)), *OURS), range(i, min(i + 8, len(files)))): p.stdin.write(np.asarray(im).tobytes())
    p.stdin.close(); sys.exit(p.wait())
