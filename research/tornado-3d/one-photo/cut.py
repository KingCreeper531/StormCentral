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
def label(im, big, small, ours=True): # across the whole top, so that nobody takes ours for a photo
    d = ImageDraw.Draw(im, "RGBA"); d.rectangle((0, 0, im.width, 132), fill=(0, 0, 0, 200)); d.text((im.width / 2, 40), big, font=font(50, "-Bold"), fill=(255, 214, 92) if ours else (250, 250, 250), anchor="mm"); f = 42
    while f > 20 and d.textlength(small, font(f)) > im.width - 40: f -= 1
    d.text((im.width / 2, 99), small, font=font(f), fill=(245, 245, 245), anchor="mm"); return im
OURS = (f"Computer picture made from one {S.get('source', 'photo')}.", S.get("only", "The photo shows one side only; the back is a guess."))
if sys.argv[2] == "beside":
    k = int(sys.argv[4]) if len(sys.argv) > 4 else 0; x = raw(k); a = label(Image.fromarray(develop(x, meter(x), k)), *OURS); p = cv2.cvtColor(cv2.imread(S["photo"]), cv2.COLOR_BGR2RGB); k_ = max(W / p.shape[1], H / p.shape[0]); w_, h = round(p.shape[1] * k_), round(p.shape[0] * k_)
    p = label(Image.fromarray(cv2.resize(p, (w_, h), interpolation=cv2.INTER_CUBIC)[(h - H) // 2:][:H, (w_ - W) // 2:][:, :W]), "The " + S.get("source", "photo"), S.get("credit", S["about"].split(";")[0]), False); s = Image.new("RGB", (W, 2 * H + 10), (20, 20, 20)); s.paste(p, (0, 0)); s.paste(a, (0, H + 10)); s.save(sys.argv[3], quality=92); sys.exit()
if sys.argv[2] == "web": # for our website: all the pictures in one file (how many, how long each is, then the pictures), the front, the back and the photo
    import io, os, struct
    out = sys.argv[3]; os.makedirs(out, exist_ok=True); n = len(files); e = np.log([meter(raw(k)) for k in range(n)]); q = np.exp(-.5 * (np.arange(-n // 2, n // 2) / (n / 26)) ** 2); e = np.exp(np.array([(np.roll(e, n // 2 - k) * q).sum() / q.sum() for k in range(n)]))
    if S.get("zoom", 1) < 1: e[0] = meter(raw(0)) # here only this one shows the photo's own cloud, so it gets its own exposure
    def one(k):
        im = label(Image.fromarray(develop(raw(k), e[k], 7, .010)), *OURS)
        b = io.BytesIO(); im.save(b, "WEBP", quality=int(sys.argv[4]) if len(sys.argv) > 4 else 72, method=6); return b.getvalue()
    with ThreadPoolExecutor(4) as pool: P = list(pool.map(one, range(n)))
    open(out + "/turn.bin", "wb").write(struct.pack(f"<{n + 1}I", n, *map(len, P)) + b"".join(P)); open(out + "/front.webp", "wb").write(P[0]); open(out + "/back.webp", "wb").write(P[n // 2]); Image.open(S["photo"]).convert("RGB").save(out + "/photo.webp", quality=84, method=6)
    print(n, "pictures,", round(sum(map(len, P)) / 1e6, 2), "MB"); sys.exit()
if sys.argv[2] == "turn": # one page, all in it, to be turned with a finger, the mouse or the arrow keys
    import base64, io
    n = len(files); e = np.log([meter(raw(k)) for k in range(n)]); q = np.exp(-.5 * (np.arange(-n // 2, n // 2) / (n / 26)) ** 2); e = np.exp(np.array([(np.roll(e, n // 2 - k) * q).sum() / q.sum() for k in range(n)])); P = []
    for k in range(0, n, 2): b = io.BytesIO(); label(Image.fromarray(develop(raw(k), e[k], 7, .012)), *OURS).resize((960, 540), Image.LANCZOS).save(b, "JPEG", quality=72, optimize=True); P.append("data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode())
    page = open("turn.html").read().replace("PICTURES", json.dumps(P)).replace("CREDIT", S.get("credit", S["about"])).replace("WRONG", S.get("how_wrong", "")); open(sys.argv[3], "w").write(page); sys.exit()
with ThreadPoolExecutor(4) as pool:
    e = np.log(list(pool.map(lambda k: meter(raw(k)), range(len(files))))); q = np.exp(-.5 * (np.arange(-36, 37) / 14) ** 2); e = np.exp(np.convolve(np.pad(e, 36, mode="edge"), q / q.sum(), "valid")) # the camera opens and closes slowly
    p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "24", "-i", "-", "-c:v", "libx264", "-preset", "slow", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", sys.argv[3]], stdin=subprocess.PIPE)
    for i in range(0, len(files), 8):
        for im in pool.map(lambda k: label(Image.fromarray(develop(raw(k), e[k], k)), *OURS), range(i, min(i + 8, len(files)))): p.stdin.write(np.asarray(im).tobytes())
    p.stdin.close(); sys.exit(p.wait())
