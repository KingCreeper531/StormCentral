"""Does "60 % within the hour" come true in cold, mixed and warm air? Counted, nothing is changed.

    told.py past <data folder> <out> <part> <parts>   days of 2025, October to March (as live.py past; a scan every 10 minutes after the start)
    told.py live <folder of live.py now> <out>        the kept estimates, once with a scan every 2 minutes and once every 10
    told.py report <out> [live]
"""
import sys, os, glob, time, calendar, gzip
import live as L
import cv2, json, numpy as np
import country as C, methods as M

TABLE = json.load(open(f"{L.HERE}/within.json"))["net_a"]
TABLE = {t: np.floor(np.array(TABLE[str(t)]) / 100 + .5).astype(np.uint8) for t in (20, 35)}

def tell(maps, temp, after):
    """[dBZ, class, tenths said, (places, came), blocks]; only where every scan after saw something."""
    ok = np.logical_and.reduce([q != 255 for q in after]); n = np.zeros((2, 3, 12, 2, C.H // L.B, C.W // L.B), np.int32)
    for k, t in enumerate((20, 35)):
        came = np.logical_or.reduce([q >= 2 * t for q in after])
        for c in range(3):
            for s in range(12): m = ok & (temp == c) & (maps[k] == s); n[k, c, s] = [L.blocks(m), L.blocks(m & came)]
    return n

def past(data, out, part, parts):
    from days import SETS
    os.makedirs(out, exist_ok=True); net = C.load(f"{L.HERE}/weights/net_a.onnx")
    days = [d for d in sorted(SETS["choose"] + SETS["choose2"]) if d[4:6] in ("10", "11", "12", "01", "02", "03")]
    for d, h in [(d, h) for d in days for h in (1, 7, 13, 19)][part::parts]:
        p = f"{out}/{d}_{h:02}.npz"; wet = f"{os.path.dirname(out)}/live_past"
        if os.path.exists(p): continue
        scans = [M.scan(data, d, h * 60 + 30 - b) for b in (30, 20, 10, 0)]; after = [M.scan(data, d, h * 60 + 30 + m) for m in range(10, 61, 10)]
        if any(q is None for q in scans + after): print(d, h, "a scan is missing", flush=True); continue
        temp = L.wet_bulb(d, h * 3600 + 1800, wet)
        if temp is None: continue
        gaps = np.logical_or.reduce([q == 255 for q in scans]).astype(np.uint8); lost = gaps | C.beside_new_gaps(scans); clean = [np.where(q == 255, 0, q).astype(np.uint8) for q in scans]
        best = {}
        for l, t, q in C.chances(net, clean, time.gmtime(calendar.timegm(time.strptime(d, "%Y%m%d")) + h * 3600 + 1800), None, gaps, lost):
            if t in TABLE: best[t] = np.maximum(best[t], q) if t in best else q
        np.savez_compressed(p, tell=tell([C.tenths(best[t], TABLE[t], clean[3], t, lost == 0) for t in (20, 35)], temp, after)); print(d, h, flush=True)

def live(folder, out):
    os.makedirs(out, exist_ok=True); have = sorted(int(os.path.basename(f)[:-4]) for f in glob.glob(f"{folder}/scans/*.png")); read = lambda s: cv2.imread(f"{folder}/scans/{s}.png", cv2.IMREAD_UNCHANGED)
    for f in sorted(glob.glob(f"{folder}/counts/*.npz")):
        last = int(os.path.basename(f)[:-4]); p = f"{out}/{last}.npz"
        if os.path.exists(p): continue
        near = lambda m: min(have, key=lambda s: abs(s - last - 60 * m)); cells = np.frombuffer(gzip.decompress(open(f"{folder}/files/{last}000.bin", "rb").read()), np.uint8).reshape(C.H, C.W)
        temp = L.wet_bulb(time.strftime("%Y%m%d", time.gmtime(last)), last % 86400, folder); maps = [cells & 15, cells >> 4]
        np.savez_compressed(p, tell=tell(maps, temp, [read(s) for s in sorted({near(m) for m in range(2, 61, 2)})]), six=tell(maps, temp, [read(near(m)) for m in range(10, 61, 10)])); print(last, flush=True)

def report(out, live=False):
    files = sorted(glob.glob(f"{out}/*.npz")); rng = np.random.default_rng(1)
    for key in ("tell", "six") if live else ("tell",):
        x = np.stack([np.load(f)[key].sum((4, 5)) for f in files]).astype(float); unit = [os.path.basename(f)[:8] for f in files]; days = sorted(set(unit))
        x = np.stack([x[[u == d for u in unit]].sum(0) for d in days]); draws = np.stack([np.bincount(rng.integers(len(days), size=len(days)), minlength=len(days)) for _ in range(2000)])
        print(f"\n{len(files)} estimates, " + ("a scan every 2 minutes" if key == "tell" and live else f"a scan every 10 minutes") + ("" if live else f", {len(days)} days, days drawn again"))
        for k, t in enumerate((20, 35)):
            print(f"\n| {t} dBZ, tenths said | " + " | ".join(map(str, range(11))) + " |\n|" + " --- |" * 12)
            for c, name in enumerate(L.TEMPS):
                row = []
                for s in range(11):
                    a = x[:, k, c, s]; v = a.sum(0); d = draws @ a
                    if v[0] < 5000: row.append("few"); continue
                    lo, hi = np.percentile(d[:, 1] / np.maximum(d[:, 0], 1), [2.5, 97.5]); row.append(f"{100 * v[1] / v[0]:.0f}" + ("" if live else f" ({100 * lo:.0f} to {100 * hi:.0f})"))
                print(f"| {name}, came in % | " + " | ".join(row) + " |")

if __name__ == "__main__":
    cv2.setNumThreads(1); a = sys.argv[1:]
    if a[0] == "past": past(a[1], a[2], int(a[3]), int(a[4]))
    elif a[0] == "live": live(a[1], a[2])
    else: report(a[1], "live" in a)
