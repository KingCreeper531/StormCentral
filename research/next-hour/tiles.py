"""Are the chances also true on the app's own radar? tiles.py fetch <folder>

The app draws Iowa State's national picture (IEM n0q), the tables were counted
on NOAA's MRMS scans. Here the forecast starts from the IEM picture alone, and
what came is read from both. One file at a time and with pauses: it's a
university's server.
"""
import os, sys, time, urllib.request
import cv2, numpy as np
import methods as M
from days import CHOOSE

DAYS, HOURS = CHOOSE[::2], (4, 13, 21)
AHEAD = (-15, 0, 10, 20, 30, 40, 45, 50, 60)
URL = "https://mesonet.agron.iastate.edu/archive/data/{0}/{1}/{2}/GIS/uscomp/n0q_{0}{1}{2}{3:02}{4:02}.png"
NORTH, WEST = 50, -126  # its corner; 0.005 degrees a cell, 5400 x 12200

def path(folder, day, hour, ahead): return f"{folder}/{day}_{hour:02}_{ahead}.png"

def to_grid(raw):
    """On the grid of the scans (0.02 degrees from 55 N, 130 W), one cell of four as the map does, half a dBZ per step."""
    x = raw[2::4, 2::4].astype(int)
    out = np.full((M.H, M.W), 255, np.uint8)
    y0, x0 = round((55 - NORTH) / 0.02), round((WEST + 130) / 0.02)
    x = np.clip(x - 65, 0, 254).astype(np.uint8)
    h, w = min(x.shape[0], M.H - y0), min(x.shape[1], M.W - x0)
    out[y0:y0 + h, x0:x0 + w] = x[:h, :w]
    return out

def fetch(folder):
    os.makedirs(folder, exist_ok=True); done = 0
    for d in DAYS:
        for h in HOURS:
            for a in AHEAD:
                p = path(folder, d, h, a)
                if os.path.exists(p): continue
                m = h * 60 + 30 + a
                try:
                    with urllib.request.urlopen(urllib.request.Request(URL.format(d[:4], d[4:6], d[6:], m // 60, m % 60), headers={"User-Agent": "radar-nowcast-research"}), timeout=60) as r: raw = r.read()
                    import io
                    from PIL import Image  # the palette's numbers, not its colors
                    im = np.array(Image.open(io.BytesIO(raw)))
                    assert im.shape == (5400, 12200) and im.dtype == np.uint8, (im.shape, im.dtype)
                    cv2.imwrite(p, to_grid(im)); done += 1
                except Exception as e: print(d, h, a, repr(e), flush=True)
                time.sleep(1)
        print(d, done, flush=True)

class Start(M.Start):
    """A start from the app's own radar: 15 minutes ago and now."""
    gap = 15
    def __init__(self, data, folder, day, hour):
        super().__init__(data, day, hour)
        self.mrms_now = self.past[0] if self.ok else None
        two = [cv2.imread(path(folder, day, hour, a), cv2.IMREAD_UNCHANGED) for a in (-15, 0)]
        self.ok = self.ok and all(x is not None for x in two)
        if not self.ok: return
        self.covered = self.covered & (two[1] != 255)
        for x in two: x[x == 255] = 0
        self.past = {16: two[0], 0: two[1]}

if __name__ == "__main__":
    fetch(sys.argv[2])
