"""One forecast for the whole country with little memory: country.py <newest scan's time as YYYYMMDDHHMM, or now> <folder>

The same steps as methods.py, net.py and learned.py, but without torch and
pySTEPS and in pieces. It needs requirements.txt and nothing else.
Scans are kept in <folder>/scans, so a run fetches only what's new (an empty
folder works too). It ends by itself after MOST_SECONDS, above MOST_MB or when
the computer has less than 300 MB left, with exit code 3, and never leaves half
a file behind. With little memory or disk free it doesn't start (exit code 0).

What it leaves in the folder (read by src/lib/next-hour in the app):
- <time>.bin, gzipped, a byte for each cell of 0.02 degrees from 55 N, 130 W,
  row by row: rain (20 dBZ) in the low half, storms (35 dBZ) in the high half.
  0 to 10 is the chance within the hour in tenths, 11 "there already at the
  scan", 15 "no radar looks there".
- latest.json, with the time of the newest scan (ms) and the name of its file.
A name never gets other content, so it can be kept for good wherever it passes.
"""
import gzip, json, os, shutil, sys, time
import cv2, numpy as np

H, W, SQUARE = 1750, 3500, 8
LEADS, LEVELS = (10, 20, 30, 44, 60), 7
KEPT = {20: 1, 35: 3}  # rain and storms: their place among the network's thresholds
PH, PW, PIECE, ROOM = 1792, 3584, 256, 64  # a grid of whole pieces, and what the network sees around each

def free_mb():
    """The memory other programs could still have. Without swap of its own, this one would push them out to the disk."""
    try: return int(next(line for line in open("/proc/meminfo") if line.startswith("MemAvailable")).split()[1]) / 1024
    except (OSError, StopIteration): return 1e9

def guard():
    """Ends the run, from a thread of its own, when it takes too long or too much memory."""
    import threading
    seconds, most, start = float(os.environ.get("MOST_SECONDS", 180)), float(os.environ.get("MOST_MB", 500)), time.time()
    def watch():
        while True:
            used = int(open("/proc/self/statm").read().split()[1]) * os.sysconf("SC_PAGE_SIZE") / 2 ** 20
            why = f"{used:.0f} MB in use" if used > most else f"{seconds:.0f} seconds are over" if time.time() - start > seconds else "the computer has less than 300 MB left" if free_mb() < 300 else None
            if why: print("stopped:", why, file=sys.stderr, flush=True); os._exit(3)
            time.sleep(0.05)
    threading.Thread(target=watch, daemon=True).start()

def write(path, img):
    cv2.imwrite(path + ".part.png", img); os.replace(path + ".part.png", path)

def to_bytes(q):
    """A scan as pySTEPS prepares it: lone cells away, then 0 to 255."""
    some = (q > 0).astype(np.uint8)
    lone = some - cv2.morphologyEx(some, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
    q = np.where(lone > 0, 0, q).astype(np.uint8)
    top = np.float32(q.max()) / 2
    return cv2.LUT(q, (np.minimum(np.arange(256, dtype=np.float32) / 2, top) / max(top, 1e-8) * 255).astype(np.uint8))

def motion(scans):
    """Dense Lucas-Kanade on squares of 8 x 8 cells, cells per 10 minutes. `scans`: oldest first, 10 minutes apart."""
    from scipy.spatial import cKDTree
    gh, gw = (H + SQUARE - 1) // SQUARE, (W + SQUARE - 1) // SQUARE
    none = np.zeros((2, gh, gw), np.float32)
    if (scans[-1] > 20).sum() < 50: return none
    xy, uv = [], []
    a = to_bytes(scans[0])
    for q in scans[1:]:
        b = to_bytes(q)
        p = cv2.goodFeaturesToTrack(a, 4000, 0.01, 10, blockSize=5)
        if p is not None:
            p = p[:, 0]
            to, found, _ = cv2.calcOpticalFlowPyrLK(a, b, p, None, winSize=(50, 50), maxLevel=3, criteria=(3, 10, 0), minEigThreshold=1e-4)
            found = found.ravel() == 1; xy.append(p[found]); uv.append((to - p)[found])
        a = b
    if not xy or not sum(map(len, xy)): return none
    xy, uv = np.concatenate(xy).astype(float), np.concatenate(uv).astype(float)
    if len(xy) > 2:  # vectors unlike their 30 neighbors
        near = cKDTree(xy).query(xy, k=min(len(xy), 31))[1][:, 1:]
        n = uv[near]; mid = n.mean(1, keepdims=True); d = n - mid
        c = np.einsum("nki,nkj->nij", d, d) / (n.shape[1] - 1); z = uv - mid[:, 0]
        det = c[:, 0, 0] * c[:, 1, 1] - c[:, 0, 1] ** 2; ok = det > 0
        far = (z[:, 0] ** 2 * c[:, 1, 1] - 2 * z[:, 0] * z[:, 1] * c[:, 0, 1] + z[:, 1] ** 2 * c[:, 0, 0]) / np.where(ok, det, 1)
        keep = ~(ok & (far > 9)); xy, uv = xy[keep], uv[keep]
    _, group = np.unique(np.floor(xy / 20), axis=0, return_inverse=True); group = group.ravel()
    order = np.argsort(group, kind="stable"); parts = np.split(order, np.flatnonzero(np.diff(group[order])) + 1)
    xy, uv = (np.array([np.median(v[p], 0) for p in parts]) for v in (xy, uv))
    gx, gy = np.meshgrid(*(np.arange(n) * SQUARE + (SQUARE - 1) / 2 for n in (gw, gh)))
    dist, at = cKDTree(xy).query(np.column_stack((gx.ravel(), gy.ravel())), k=min(20, len(xy)))
    dist, at = dist.reshape(gh * gw, -1), at.reshape(gh * gw, -1)
    w = (dist / SQUARE + 0.5) ** -0.5; w /= w.sum(1, keepdims=True)
    return (uv[at] * w[..., None]).sum(1).T.reshape(2, gh, gw).astype(np.float32)

def shifts(flow, minutes):
    """How far away each square's echo comes from (cells), per lead: net.trace on the squares alone."""
    h, w = flow.shape[1:]; f = flow / SQUARE
    hx, hy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32)); x, y = hx.copy(), hy.copy()
    at = lambda x, y, k: [cv2.remap(g, x, y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) * k for g in f]
    out, t = {}, 0
    for m in minutes:
        k = np.float32((m - t) / 10); t = m
        u, v = at(x, y, k); u, v = at(x - u / 2, y - v / 2, k)
        x, y = x - u, y - v; out[m] = np.stack([x - hx, y - hy]) * SQUARE
    return out

def places(shift, y0, y1, x0, x1, times=SQUARE):
    """`shift` for the cells of a window: linear between the middles of squares, like torch's interpolate."""
    gy, gx = np.meshgrid((np.arange(y0, y1, dtype=np.float32) + 0.5) / times - 0.5, (np.arange(x0, x1, dtype=np.float32) + 0.5) / times - 0.5, indexing="ij")
    return [cv2.remap(s, gx, gy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) for s in shift]

def window(img, sx, sy, y0, x0, border):
    """The picture under the places of a window, reading only the part it needs."""
    h, w = sx.shape
    x = np.arange(x0, x0 + w, dtype=np.float32) + sx; y = np.arange(y0, y0 + h, dtype=np.float32)[:, None] + sy
    ya, yb = max(0, min(int(y.min()) - 2, H - 1)), max(1, min(int(y.max()) + 3, H)); xa, xb = max(0, min(int(x.min()) - 2, W - 1)), max(1, min(int(x.max()) + 3, W))
    return cv2.remap(img[ya:yb, xa:xb].astype(np.float32), x - xa, y - ya, cv2.INTER_LINEAR, borderMode=border, borderValue=0)

def facts(when, lat, lon):
    sun = (when.tm_hour + when.tm_min / 60 + lon / 15) / 24 * 2 * np.pi; year = when.tm_yday / 365.25 * 2 * np.pi
    return np.array([[np.sin(sun), np.cos(sun), np.sin(year), np.cos(year), (lat - 38) / 10, (lon + 95) / 20]], np.float32)

def chances(net, scans, when, flow=None, gaps=None, lost=None):
    """(lead, dBZ, 1000 times the root of the chance), one after the other, from four scans, oldest first (half dBZ, no gaps).

    `gaps`: where one of the scans saw nothing. `lost` gets those places, and the ones that what's there would move to.
    """
    if flow is None: flow = motion(scans)
    flow = np.pad(flow, [(0, 0), (0, PH // 8 - flow.shape[1]), (0, PW // 8 - flow.shape[2])], mode="edge")
    back, on = shifts(flow, (10, 20, 30)), shifts(flow, LEADS)
    still = {(l, t): np.zeros((PH, PW), np.uint16) for l in LEADS for t in KEPT}  # at the storm's place now
    for y in range(0, PH, PIECE):
        for x in range(0, PW, PIECE):
            ya, xa, yb, xb = max(0, y - ROOM), max(0, x - ROOM), min(PH, y + PIECE + ROOM), min(PW, x + PIECE + ROOM)
            seen = np.zeros((1, 4, yb - ya, xb - xa), np.float32)
            part = scans[3][ya:yb, xa:xb]; seen[0, 0, :part.shape[0], :part.shape[1]] = part
            for i, m in ((2, 10), (1, 20), (0, 30)): seen[0, 4 - 1 - i] = window(scans[i], *places(back[m], ya, yb, xa, xb), ya, xa, cv2.BORDER_CONSTANT)
            half = np.stack(places(flow, ya // 2, yb // 2, xa // 2, xb // 2, 4))[None]
            raw = net.run(None, {"scans": seen / 2, "flow": half, "facts": facts(when, 55 - (y + 128) * 0.02, -130 + (x + 128) * 0.02)})[0][0, :, y - ya:y - ya + PIECE, x - xa:x - xa + PIECE]
            for i, l in enumerate(LEADS):
                for t, k in KEPT.items(): still[l, t][y:y + PIECE, x:x + PIECE] = np.round(1000 / np.sqrt(1 + np.exp(-raw[i * LEVELS + k])))
    for l in LEADS:
        for t in KEPT:
            src, dst = still.pop((l, t)), np.empty((H, W), np.uint16)
            for y in range(0, H, 250):  # the chance itself is carried, not its root
                sx, sy = places(on[l], y, y + 250, 0, W); gx = np.arange(W, dtype=np.float32) + sx; gy = np.arange(y, y + 250, dtype=np.float32)[:, None] + sy
                a, b = max(0, min(int(gy.min()) - 2, PH - 2)), min(PH, max(2, int(gy.max()) + 3))
                p = (src[a:b].astype(np.float32) / 1000) ** 2
                if gaps is not None and t == 20: lost[y:y + 250] |= cv2.remap(gaps[a:min(b, H)], gx, gy - a, cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE)
                dst[y:y + 250] = np.round(1000 * np.sqrt(cv2.remap(p, gx, gy - a, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)))
            del src; yield l, t, dst

def load(path):
    import onnxruntime as ort
    o = ort.SessionOptions(); o.intra_op_num_threads = 1; o.enable_cpu_mem_arena = False; o.enable_mem_pattern = False
    return ort.InferenceSession(path, o, providers=["CPUExecutionProvider"])

def shrink(img, a, b, rows=700):
    """fetch.shrink in strips."""
    zero, none = round(-a / b), (-900 - a) / b
    out = np.empty((img.shape[0] // 2, img.shape[1] // 2), np.uint8)
    for y in range(0, img.shape[0], rows):
        part = img[y:y + rows]
        fine = cv2.subtract(part, np.full_like(part, zero)) * 16
        q = np.minimum(np.round(cv2.resize(fine, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA) * np.float32(b * 2 / 16)), 250).astype(np.uint8)
        gone = part <= none
        q[gone[::2, ::2] | gone[1::2, 1::2]] = 255
        out[y // 2:(y + rows) // 2] = q
    return out

SEEN = 4_070_000  # cells the country's radars see on a usual day (4.03 to 4.08 million on 18 days of 2026)

def beside_new_gaps(scans):
    """Around gaps that aren't in all four scans: what's missing there looks to the network like storms that ended.

    130 km far. When more than 3000 cells are new in the newest scan, 300 km around those: that far the network takes the
    end of a storm for the end of what's beside it (results/holes-2026.md).
    """
    gone = [(q == 255) for q in scans]
    single = lambda new: cv2.morphologyEx(new.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))  # single cells at the edge come and go
    around = lambda new, reach: (cv2.distanceTransform(1 - new, cv2.DIST_L2, 5) <= reach).astype(np.uint8) if new.any() else new
    out = around(single(np.logical_or.reduce(gone) & ~np.logical_and.reduce(gone)), 64)
    now = gone[3] & ~np.logical_and.reduce(gone[:3])
    return out | around(single(now), 148) if now.sum() > 3000 else out

def tenths(best, within, scan, level, known):
    """What people get to see: the highest chance of any lead (its root) as the chance within the hour, in tenths."""
    t = within[best]
    t[scan >= 2 * level] = 11; t[~known] = 15
    return t

def publish(folder, last, cells, keep=3600):
    """The file first, then the word that it's there. Older ones go after an hour."""
    name = f"{int(last) * 1000}.bin"
    for path, data in ((name, gzip.compress(cells.tobytes(), 6, mtime=0)), ("latest.json", json.dumps({"v": 1, "time": int(last) * 1000, "file": name}).encode())):
        with open(f"{folder}/{path}.part", "wb") as f: f.write(data)
        os.replace(f"{folder}/{path}.part", f"{folder}/{path}")
    for f in os.listdir(folder):
        if f.endswith(".part"): os.remove(f"{folder}/{f}")  # of a run that was stopped
        elif f.endswith(".bin") and f[:-4].isdigit() and int(f[:-4]) < (int(last) - keep) * 1000: os.remove(f"{folder}/{f}")

def newest(at, folder):
    """The scans 30, 20, 10 and 0 minutes before `at` (seconds), or before the newest there is when `at` is None."""
    import mrms
    have = {}
    for t in {(at or time.time()) // 86400, ((at or time.time()) - 2400) // 86400}:
        day = time.strftime("%Y%m%d", time.gmtime(t * 86400))
        have |= {t * 86400 + s: k for s, k in mrms.listing(day, "MergedBaseReflectivityQC_00.50").items()}
    last = max(have) if at is None else min(have, key=lambda s: abs(s - at - 30))
    near = lambda t: min(have, key=lambda s: abs(s - t))
    # One missing scan would stop this run and the two after it, so it may start from one up to 8 minutes older.
    for last in sorted((s for s in have if 0 <= last - s <= 510), reverse=True):
        four = [near(last - back) for back in (1800, 1200, 600, 0)]
        if all(abs(s - last + back) <= 90 for s, back in zip(four, (1800, 1200, 600, 0))): break
    else: raise SystemExit("too many scans are missing")
    out = []
    for s in four:
        p = f"{folder}/{int(s)}.png"
        if not os.path.exists(p):
            write(p, shrink(*mrms.packed(mrms.get(mrms.S3 + have[s]))))
        out.append(p)
    for f in os.listdir(folder):  # older scans aren't needed again
        if f.endswith(".png") and f[:-4].isdigit() and int(f[:-4]) < last - 2400: os.remove(f"{folder}/{f}")
    scans = [cv2.imread(p, cv2.IMREAD_UNCHANGED) for p in out]
    for p, q in zip(out, scans):
        if q is None or q.shape != (H, W): os.remove(p); raise SystemExit(f"{p} was broken and is gone: the next run gets it again")
    return last, scans

if __name__ == "__main__":
    import calendar, resource
    cv2.setNumThreads(1); guard(); clock = time.time()
    when, folder = sys.argv[1:3]; here = os.path.dirname(os.path.abspath(__file__))
    if (left := free_mb()) < 900: print(f"left out: {left:.0f} MB of memory free, and it starts from 900"); sys.exit()
    os.makedirs(f"{folder}/scans", exist_ok=True)
    if (left := shutil.disk_usage(folder).free / 2 ** 20) < 300: print(f"left out: {left:.0f} MB of disk free, and it starts from 300"); sys.exit()
    for f in os.listdir(f"{folder}/scans"):
        if ".part" in f: os.remove(f"{folder}/scans/{f}")  # of a run that was stopped
    last, scans = newest(None if when == "now" else calendar.timegm(time.strptime(when, "%Y%m%d%H%M")), f"{folder}/scans")
    if os.path.exists(f"{folder}/{int(last) * 1000}.bin"): print("nothing new"); sys.exit()
    if np.array_equal(scans[3], scans[2]): raise SystemExit("the newest scan is the one from 10 minutes before: the pictures stand still")
    gaps = np.zeros((H, W), np.uint8)
    for q in scans: gaps |= (q == 255).view(np.uint8)
    # Radars overlap: with a quarter of the ground gone, about a third of them are out.
    if (seen := int((gaps == 0).sum())) < 0.75 * SEEN: raise SystemExit(f"only {100 * seen / SEEN:.0f} % of what the radars usually see is there")
    lost = gaps | beside_new_gaps(scans)
    for q in scans: q[q == 255] = 0
    print(f"scans {time.time() - clock:.1f} s", flush=True)
    best = {t: np.zeros((H, W), np.uint16) for t in KEPT}  # the highest chance of any lead
    net = json.load(open(f"{here}/chosen.json"))["network"]; table = json.load(open(f"{here}/within.json"))[net]
    for _, t, p in chances(load(f"{here}/weights/{net}.onnx"), scans, time.gmtime(last), None, gaps, lost): np.maximum(best[t], p, out=best[t])
    cells = np.zeros((H, W), np.uint8)
    for (t, p), up in zip(best.items(), (0, 4)):
        within = np.floor(np.array(table[str(t)]) / 100 + 0.5).astype(np.uint8)
        cells |= tenths(p, within, scans[3], t, lost == 0) << up
    publish(folder, last, cells)
    print(f"done {time.time() - clock:.1f} s, {time.time() - last:.0f} s after its scan, peak {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024:.0f} MB")
