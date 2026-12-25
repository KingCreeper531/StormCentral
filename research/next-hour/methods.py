"""The simple methods. Each takes a Start (the scans so far) and gives {lead: strength in half dBZ}."""
import os, subprocess, tempfile, warnings
import cv2, numpy as np
if os.environ.get('ONE_CORE'): cv2.setNumThreads(1)
warnings.filterwarnings("ignore")

H, W = 1750, 3500
LEADS = (10, 20, 30, 40, 44, 50, 60)
SCORED = (10, 20, 30, 44, 60)
THRESHOLDS = (20, 35, 45)
HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.environ.get("APP_BUILD", "/tmp/next-hour-app.mjs")

def scan(root, day, minute):
    """The scan at a minute of the day (None when missing)."""
    p = f"{root}/{day}/{minute // 60:02}{minute % 60:02}.png"
    return cv2.imread(p, cv2.IMREAD_UNCHANGED) if os.path.exists(p) else None

class Start:
    """Everything known at the start of a forecast, half past `hour`."""
    def __init__(self, root, day, hour, app=True):
        self.root, self.day, self.hour = root, day, hour
        t = hour * 60 + 30
        self.past = {b: scan(root, day, t - b) for b in (30, 20, 16, 10, 0)}
        if not app: del self.past[16]  # only today's app looks 16 minutes back
        self.ok = all(x is not None for x in self.past.values())
        if self.ok:
            self.covered = self.past[0] != 255
            for x in self.past.values(): x[x == 255] = 0
        self.flow_ = None
    def truth(self, lead): return scan(self.root, self.day, self.hour * 60 + 30 + lead)
    def coarse_flow(self): return lucas_kanade_coarse(np.stack([self.past[b] for b in (30, 20, 10, 0)]).astype(np.float32) / 2)
    def flow(self):
        """Dense Lucas-Kanade (pySTEPS), cells per 10 minutes."""
        if self.flow_ is None:
            self.flow_ = smooth(self.coarse_flow(), H, W)
        return self.flow_

def persistence(s): return {l: s.past[0] for l in LEADS}

def lucas_kanade_coarse(seq, corners=4000, coarse=8):
    """pySTEPS' dense Lucas-Kanade. Between its vectors the motion is worked out on every 8th cell, not on each: the same field, much sooner."""
    import xarray as xr
    from pysteps.motion.lucaskanade import dense_lucaskanade
    from pysteps.utils.cleansing import decluster
    from pysteps.utils.interpolate import idwinterp2d
    if (seq[-1] > 10).sum() < 50: return np.zeros((2, (H + coarse - 1) // coarse, (W + coarse - 1) // coarse), np.float32)
    ds = xr.Dataset({"dbz": (("time", "y", "x"), seq)}, attrs={"precip_var": "dbz"})
    xy, uv = dense_lucaskanade(ds, dense=False, fd_kwargs={"max_corners": corners})
    if len(xy): xy, uv = decluster(xy, uv, 20, 1, False)
    if not len(xy): return np.zeros((2, (H + coarse - 1) // coarse, (W + coarse - 1) // coarse), np.float32)
    return idwinterp2d(xy, uv, *[np.arange((n + coarse - 1) // coarse) * coarse + (coarse - 1) / 2 for n in (W, H)]).astype(np.float32)

def smooth(grid, h, w, coarse=8):
    """A motion known in the middles of 8 x 8 squares, for every cell."""
    gh, gw = grid.shape[1:]
    return np.stack([cv2.resize(g, (gw * coarse, gh * coarse), interpolation=cv2.INTER_LINEAR)[:h, :w] for g in grid])

def trace(flow, leads=LEADS):
    """Where each cell's echo comes from, per lead: pySTEPS' semi-Lagrangian scheme (midpoint rule)."""
    h, w = flow.shape[1:]
    gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    at = lambda x, y, k: np.stack([cv2.remap(f, x, y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) for f in flow]) * k
    x, y, step, t, out = gx.copy(), gy.copy(), None, 0, {}
    for lead in leads:
        k = (lead - t) / 10; t = lead
        if step is None: step = flow * k
        step = at(x - step[0] / 2, y - step[1] / 2, k)
        x, y = x - step[0], y - step[1]
        out[lead] = (x, y)
        step = at(x, y, k)
    return out

def advect(field, flow, leads=LEADS, order=1):
    f = field.astype(np.float32)
    return {l: cv2.remap(f, x, y, cv2.INTER_LINEAR if order else cv2.INTER_NEAREST, borderValue=0) for l, (x, y) in trace(flow, leads).items()}

def optical_flow(s): return advect(s.past[0], s.flow())
def optical_flow_nearest(s): return advect(s.past[0], s.flow(), order=0)

def build():
    root = os.path.join(HERE, "..", "..")
    subprocess.run([f"{root}/node_modules/.bin/esbuild", f"{HERE}/app.ts", "--bundle", "--platform=node", "--format=esm", f"--outfile={BUILD}", "--log-level=error"], check=True)

def app(s, factor=2):
    with tempfile.TemporaryDirectory() as d:
        for n, b in (("a", 16), ("b", 0)): s.past[b].tofile(f"{d}/{n}")
        subprocess.run(["node", BUILD, f"{d}/a", f"{d}/b", str(getattr(s, "gap", 16)), str(factor), f"{d}/o"], check=True, stdout=subprocess.DEVNULL)
        out = np.fromfile(f"{d}/o", np.uint8).reshape(len(LEADS), H, W)
    return dict(zip(LEADS, out))
def app_fine(s): return app(s, 1)

SIMPLE = {"persistence": persistence, "app": app, "app_fine": app_fine, "flow": optical_flow, "flow_nearest": optical_flow_nearest}
