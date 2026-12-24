"""Does it say nothing where data is missing? Real scans with made-up gaps: gaps.py <folder of country.py with its scans>"""
import calendar, glob, os, shutil, subprocess, sys, tempfile, time
import cv2, numpy as np
import country as C, mrms
C.mrms = mrms

def forecast(net, table, scans, when):
    gaps = np.zeros((C.H, C.W), np.uint8)
    for q in scans: gaps |= (q == 255).view(np.uint8)
    lost, best = gaps | C.beside_new_gaps(scans), {t: np.zeros((C.H, C.W), np.uint16) for t in C.KEPT}
    clean = [np.where(q == 255, 0, q).astype(np.uint8) for q in scans]
    for _, t, p in C.chances(net, clean, when, None, gaps, lost): np.maximum(best[t], p, out=best[t])
    return {t: C.tenths(best[t], table[t], clean[3], t, lost == 0) for t in C.KEPT}

def moving_out(net, table):
    """A made-up line of storms, 100 km/h to the east, whose radar goes off just before the newest scan: is anywhere it gets to called unlikely?"""
    y0, x0, step = 700, 1500, 100 / 6 / 2.03 / np.cos(np.radians(41))
    gy, gx = np.mgrid[:C.H, :C.W].astype(np.float32); rng = np.random.default_rng(1); grain = cv2.GaussianBlur(rng.standard_normal((C.H, C.W)).astype(np.float32), (0, 0), 3); grain *= 8 / grain.std()
    def at(n):  # n times 10 minutes after the newest
        cx = x0 + n * step; far = np.hypot((gy - y0) / 3, gx - cx)
        q = 100 * np.exp(-(far / 14) ** 2) + 50 * np.exp(-(far / 35) ** 2) + np.roll(grain, round(n * step), 1)
        return np.where(far < 60, np.clip(q, 0, 130), 0).astype(np.uint8)
    scans = [at(n) for n in (-3, -2, -1, 0)]; when = time.gmtime(calendar.timegm((2026, 5, 18, 22, 0, 0)))
    hole = np.hypot(gy - y0, gx - x0) < 40; cut = [*scans[:3], np.where(hole, 255, scans[3]).astype(np.uint8)]
    whole, got = forecast(net, table, scans, when), forecast(net, table, cut, when)
    for t in C.KEPT:
        likely = (whole[t] >= 5) & (whole[t] < 11) & ~hole; left = (got[t] < 5) & likely
        print(f"{t} dBZ: likely at {int(likely.sum())} places outside the hole; there with the hole: no estimate {100 * (got[t][likely] == 15).mean():.1f} %, still likely {100 * ((got[t][likely] >= 5) & (got[t][likely] < 15)).mean():.1f} %, called less likely {int(left.sum())}; inside the hole an answer at {int((got[t][hole] != 15).sum())}")
        assert likely.sum() > 1000 and not left.any() and (got[t][hole] == 15).all()

if __name__ == "__main__":
    import json
    here = os.path.dirname(os.path.abspath(__file__)); have = sorted(glob.glob(f"{sys.argv[1]}/scans/*.png")); at = lambda p: int(os.path.basename(p)[:-4])
    names = [min(have, key=lambda p: abs(at(have[-1]) - back - at(p))) for back in (1800, 1200, 600, 0)]
    scans = [cv2.imread(p, cv2.IMREAD_UNCHANGED) for p in names]; when = time.gmtime(int(os.path.basename(names[-1])[:-4]))
    net = C.load(f"{here}/weights/net_a.onnx")
    table = {int(t): np.floor(np.array(v) / 100 + 0.5).astype(np.uint8) for t, v in json.load(open(f"{here}/within.json"))["net_a"].items()}
    moving_out(net, table)
    whole = forecast(net, table, scans, when); blind = np.logical_or.reduce([q == 255 for q in scans])
    print(f"as it is: no answer at {100 * (whole[20] == 15).mean():.1f} % of the grid, {100 * (scans[3] == 255).mean():.1f} % without radar in the newest scan")
    # A radar out: 230 km around the rainiest place that all scans see.
    rain = cv2.blur((scans[3] != 255) * (scans[3] >= 40).astype(np.float32), (201, 201)); rain[:150] = rain[-150:] = 0; rain[:, :150] = rain[:, -150:] = 0
    y, x = np.unravel_index(rain.argmax(), rain.shape); print(f"gap around {55 - y * 0.02:.1f} N, {130 - x * 0.02:.1f} W")
    hole = np.hypot(*(np.mgrid[:C.H, :C.W] - np.array([y, x])[:, None, None])) < 100
    for title, which in (("in the newest scan", [3]), ("in the scan before", [2]), ("in the oldest", [0]), ("in all four", [0, 1, 2, 3])):
        cut = [np.where(hole & (i in which), 255, q).astype(np.uint8) for i, q in enumerate(scans)]; got = forecast(net, table, cut, when)
        ring = (np.hypot(*(np.mgrid[:C.H, :C.W] - np.array([y, x])[:, None, None])) < 145) & ~hole & (whole[20] >= 3) & (whole[20] <= 10)
        print(f"  colored places up to 100 km outside: {int(ring.sum())}, now silent {100 * (got[20][ring] == 15).mean():.0f} %, lost their color {100 * (got[20][ring] < 3).mean():.1f} %")
        both = (got[20] != 15) & (whole[20] < 11) & (got[20] < 11); off = np.abs(got[20].astype(int) - whole[20])[both]
        print(f"{title}: says something inside the gap at {int((got[20][hole] != 15).sum())} places; silent at {int(((got[20] == 15) & (whole[20] != 15) & ~hole).sum())} more around it; elsewhere {100 * (off > 1).mean():.3f} % changed by more than 1 in 10")
    # Files that are broken or missing, and pictures that stand still: the program itself, with the times it knows.
    def run(change):
        with tempfile.TemporaryDirectory() as d:
            os.makedirs(f"{d}/scans"); [shutil.copy(p, f"{d}/scans") for p in names]; change(d)
            r = subprocess.run([sys.executable, f"{here}/country.py", time.strftime("%Y%m%d%H%M", when), d], capture_output=True, text=True)
            return r.returncode, sorted(f for f in os.listdir(d) if f != "scans"), (r.stderr.strip() or r.stdout.strip()).splitlines()[-1][:110]
    print("standing still:", run(lambda d: shutil.copy(f"{d}/scans/{os.path.basename(names[2])}", f"{d}/scans/{os.path.basename(names[3])}")))
    print("half a file:", run(lambda d: open(f"{d}/scans/{os.path.basename(names[3])}", "r+b").truncate(9000)))
    print("nothing wrong:", run(lambda d: None))
    # A new hole in the newest scan: silence around it, not for the whole country. With too much gone, nothing.
    def punch(d, size, which=(3,), at=(y, x)):
        near = np.hypot(*(np.mgrid[:C.H, :C.W] - np.array(at)[:, None, None])) < size
        for i in which: cv2.imwrite(f"{d}/scans/{os.path.basename(names[i])}", np.where(near, 255, scans[i]).astype(np.uint8))
    print("a new hole 400 km wide:", run(lambda d: punch(d, 100)))
    print("a new hole 40 km wide:", run(lambda d: punch(d, 10)))
    print("in the middle of the country, a hole 2400 km wide:", run(lambda d: punch(d, 600, at=(750, 1750))))
    print("the same in all four:", run(lambda d: punch(d, 600, range(4), (750, 1750))))
    # Scans that NOAA doesn't have: the list without them.
    real, newest = C.mrms.listing, None
    midnight = lambda day: calendar.timegm(time.strptime(day, "%Y%m%d"))
    today = time.strftime("%Y%m%d", time.gmtime()); newest = midnight(today) + max(real(today, "MergedBaseReflectivityQC_00.50"))
    for lo, hi in ((9, 11), (29, 31), (6, 14), (4, 40)):
        C.mrms.listing = lambda day, product: {s: k for s, k in real(day, product).items() if not lo * 60 <= newest - midnight(day) - s <= hi * 60}
        with tempfile.TemporaryDirectory() as d:
            try: print(f"nothing from {lo} to {hi} min back: starts from the scan {(newest - C.newest(None, d)[0]) / 60:.0f} min back")
            except SystemExit as e: print(f"nothing from {lo} to {hi} min back: {e}")
