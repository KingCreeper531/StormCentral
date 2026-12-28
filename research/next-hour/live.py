"""How good is it live, and in cold, slow and wide rain? The rules: LIVE.md.

    live.py now <folder>                   counts every estimate in <folder>/files (as the server gave them) whose hour is over
    live.py past <data folder> <out> [1,7,13,19]   the same on days of 2025, October to March (scans by fetch.py)
    live.py report <out> [today]           what came of it; `today`: blocks drawn again in place of days
"""
import glob, gzip, json, os, sys, time, calendar
for v in ("ONE_CORE", "OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS"): os.environ.setdefault(v, "1")
import cv2, numpy as np
import country as C, methods as M, mrms

C.KEPT = {20: 1, 35: 3, 45: 5}
HERE = os.path.dirname(os.path.abspath(__file__))
CHOSEN = json.load(open(f"{HERE}/chosen.json")); CUTS = CHOSEN["cuts"]["net_a"]
METHODS, TEMPS, B = ("net_a", "stays", "only moves", "Future radar"), ("cold", "mixed", "warm"), 250
STORM = (int((55 - 48) / .02), int((55 - 37) / .02), int((130 - 83) / .02), int((130 - 66) / .02))
_net = []

def blocks(a): return a.reshape(C.H // B, B, C.W // B, B).sum((1, 3))

def wet_bulb(day, sec, folder):
    """Classes 0, 1, 2 (cold, mixed, warm) and 3 where the model has none, from the last full hour."""
    p = f"{folder}/wet_{day}_{sec // 3600:02}.png"
    if not os.path.exists(p):
        have = mrms.listing(day, "Model_WetBulbTemp_00.50"); s = max((k for k in have if k <= sec), default=None)
        if s is None: return None
        img, a, b = mrms.packed(mrms.get(mrms.S3 + have[s])); v = a + b * img[::2, ::2].astype(np.float32)
        C.write(p, np.where(v < -90, 3, np.where(v <= 0, 0, np.where(v <= 1.5, 1, 2))).astype(np.uint8))
    return cv2.imread(p, cv2.IMREAD_UNCHANGED)

def moved(q, flow, leads):
    f = np.pad(flow, [(0, 0), (0, C.PH // 8 - flow.shape[1]), (0, C.PW // 8 - flow.shape[2])], mode="edge")
    gy, gx = np.meshgrid(np.arange(C.H, dtype=np.float32), np.arange(C.W, dtype=np.float32), indexing="ij")
    out = {}
    for l, s in C.shifts(f, leads).items():
        sx, sy = C.places(s, 0, C.H, 0, C.W); out[l] = cv2.remap(q.astype(np.float32), gx + sx, gy + sy, cv2.INTER_LINEAR, borderValue=0)
    return out

class Same:
    """What methods.app asks for."""
    def __init__(self, before, now): self.past = {16: before, 0: now}

def count(scans, before, truth, when, temp, chances=None):
    """`scans`: 30, 20, 10, 0 minutes before, `before` 16. `truth`: {lead: scan}. Hits, made, seen per 5-degree block."""
    seen = np.logical_and.reduce([q != 255 for q in scans]); clean = [np.where(q == 255, 0, q).astype(np.uint8) for q in scans]
    flow = C.motion(clean); now = clean[3]
    if chances is None:
        if not _net: _net.append(C.load(f"{HERE}/weights/net_a.onnx"))
        chances = {(l, t): p for l, t, p in C.chances(_net[0], clean, when, flow)}
    move = moved(now, flow, C.LEADS); future = M.app_fine(Same(np.where(before == 255, 0, before).astype(np.uint8), now)) if before is not None else None
    n = np.zeros((len(METHODS), len(C.LEADS), 3, 3, 3, C.H // B, C.W // B), np.int32); wrong = np.zeros((len(C.LEADS), 3, 3, 2, C.H // B, C.W // B), np.float32)
    for i, l in enumerate(C.LEADS):
        if l not in truth or truth[l] is None: continue
        ok = seen & (truth[l] != 255)
        for k, t in enumerate((20, 35, 45)):
            came = (truth[l] >= 2 * t) & ok
            says = [chances[l, t] >= CUTS[f"{l}_{t}"], now >= 2 * t, move[l] >= 2 * t] + ([future[l] >= 2 * t] if future else [])
            sq = (np.square(chances[l, t].astype(np.float32) / 1000) - came) ** 2
            for c in range(3):
                m = ok & (temp == c); wrong[i, k, c] = [blocks(sq * m), blocks(m)]
                for j, s in enumerate(says): s = s & m; n[j, i, k, c] = [blocks(s & came), blocks(s), blocks(came & m)]
    speed = np.hypot(flow[0] * 0.02 * 111 * np.cos(np.deg2rad(55 - (np.arange(flow.shape[1]) + .5) * .16))[:, None], flow[1] * 0.02 * 111) * 6
    big = cv2.resize(speed.astype(np.float32), (C.W, C.H), interpolation=cv2.INTER_NEAREST); wet = now >= 40
    return {"n": n, "wrong": wrong, "cover": blocks(seen), "rain": blocks(wet), "heavy": blocks(now >= 90), "speed": blocks(big * wet) / np.maximum(blocks(wet), 1), "future": future is not None}

def past(data, out, hours=(1, 7, 13, 19)):
    from days import SETS
    os.makedirs(out, exist_ok=True)
    for d in sorted(SETS["choose"] + SETS["choose2"]):
        if d[4:6] not in ("10", "11", "12", "01", "02", "03"): continue
        for h in hours:
            p = f"{out}/{d}_{h:02}.npz"
            if os.path.exists(p): continue
            s = M.Start(data, d, h)
            raw = [M.scan(data, d, h * 60 + 30 - b) for b in (30, 20, 10, 0)]
            if any(q is None for q in raw): print(d, h, "a scan is missing", flush=True); continue
            temp = wet_bulb(d, h * 3600 + 1800, out)
            if temp is None: print(d, h, "no temperature", flush=True); continue
            when = time.gmtime(calendar.timegm(time.strptime(d, "%Y%m%d")) + h * 3600 + 1800)
            np.savez_compressed(p, **count(raw, M.scan(data, d, h * 60 + 14), {l: M.scan(data, d, h * 60 + 30 + l) for l in C.LEADS}, when, temp))
    print("done")

def now(folder):
    """The server's files. What it can't count yet, it leaves for the next time."""
    os.makedirs(f"{folder}/scans", exist_ok=True); os.makedirs(f"{folder}/counts", exist_ok=True)
    have = {}
    def listing(s):
        day = time.strftime("%Y%m%d", time.gmtime(s))
        if day not in have: b = calendar.timegm(time.strptime(day, "%Y%m%d")); have[day] = {b + k: v for k, v in mrms.listing(day, "MergedBaseReflectivityQC_00.50").items()}
        return have[day]
    def scan(s, most=90):
        got = {**listing(s - 120), **listing(s + 120)}; k = min(got, key=lambda x: abs(x - s), default=None)
        if k is None or abs(k - s) > most: return None
        p = f"{folder}/scans/{k}.png"
        if not os.path.exists(p):
            try: C.write(p, C.shrink(*mrms.packed(mrms.get(mrms.S3 + got[k]))))
            except ValueError: return None
        return cv2.imread(p, cv2.IMREAD_UNCHANGED)
    table = json.load(open(f"{HERE}/within.json"))["net_a"]
    for f in sorted(glob.glob(f"{folder}/files/*.bin")):
        last = int(os.path.basename(f)[:-7]); p = f"{folder}/counts/{last}.npz"
        if os.path.exists(p) or time.time() < last + 3600 + 240: continue
        scans = [scan(last - b) for b in (1800, 1200, 600, 0)]
        if any(q is None for q in scans): print(last, "a scan is missing", flush=True); continue
        cells = np.frombuffer(gzip.decompress(open(f, "rb").read()), np.uint8).reshape(C.H, C.W)
        # The server's own steps, to see that this is what it shows.
        gaps = np.logical_or.reduce([q == 255 for q in scans]).astype(np.uint8); lost = gaps | C.beside_new_gaps(scans); clean = [np.where(q == 255, 0, q).astype(np.uint8) for q in scans]
        if not _net: _net.append(C.load(f"{HERE}/weights/net_a.onnx"))
        ch = {(l, t): q for l, t, q in C.chances(_net[0], clean, time.gmtime(last), None, gaps, lost)}
        mine = np.zeros((C.H, C.W), np.uint8)
        for t, up in ((20, 0), (35, 4)): mine |= C.tenths(np.max([ch[l, t] for l in C.LEADS], 0), np.floor(np.array(table[str(t)]) / 100 + .5).astype(np.uint8), clean[3], t, lost == 0) << up
        same = float((mine == cells).mean())
        temp = wet_bulb(time.strftime("%Y%m%d", time.gmtime(last)), last % 86400, folder)
        res = count(scans, scan(last - 960), {l: scan(last + 60 * l) for l in C.LEADS}, time.gmtime(last), temp, ch)
        after = [q for m in range(2, 61, 2) if (q := scan(last + 60 * m, 60)) is not None]
        ok = np.sum([q == 255 for q in after], 0) <= 2; tell = np.zeros((2, 3, 12, 2, C.H // B, C.W // B), np.int32)
        for k, (t, v) in enumerate(((20, cells & 15), (35, cells >> 4))):
            came = np.logical_or.reduce([(q >= 2 * t) & (q != 255) for q in after])
            for c in range(3):
                for s in range(11): m = ok & (temp == c) & (v == s); tell[k, c, s] = [blocks(m), blocks(m & came)]
        np.savez_compressed(p, **res, same=same, tell=tell, after=len(after))
        print(time.strftime("%H:%M:%S", time.gmtime(last)), f"same {100 * same:.2f} %, {len(after)} scans after", flush=True)

def report(out, today=False):
    files = sorted(glob.glob(f"{out}/*.npz")); zs = [dict(np.load(f)) for f in files]
    if today: zs = [z for z in zs if z["same"] >= .995 or print("left out: not the server's map")]
    days = sorted({os.path.basename(f)[:8] for f in files}); rng = np.random.default_rng(1)
    print(f"{len(zs)} estimates" + ("" if today else f" on {len(days)} days"))
    n = np.stack([z["n"] for z in zs]).astype(float)  # start, method, lead, dBZ, temperature, (hits, made, seen), y, x
    wide = np.stack([(z["rain"] >= .1 * np.maximum(z["cover"], 1)) & (z["heavy"] < .01 * z["rain"]) for z in zs]); slow = np.stack([z["speed"] < 35 for z in zs])
    all_ = np.ones_like(wide); box = np.zeros_like(wide); box[:, STORM[0] // B:-(-STORM[1] // B), STORM[2] // B:-(-STORM[3] // B)] = True
    if today: unit = np.arange(98); draws = np.stack([np.bincount(rng.integers(98, size=98), minlength=98) for _ in range(2000)])
    else: which = np.array([days.index(os.path.basename(f)[:8]) for f in files]); draws = np.stack([np.bincount(rng.integers(len(days), size=len(days)), minlength=len(days)) for _ in range(2000)])
    csi = lambda a: a[..., 0] / np.maximum(a[..., 1] + a[..., 2] - a[..., 0], 1e-9)
    for name, where, temps in (("everywhere", all_, (0, 1, 2)), *((x, all_, (i,)) for i, x in enumerate(TEMPS)), ("wide", wide, (0, 1, 2)), ("wide and slow", wide & slow, (0, 1, 2)), ("wide, slow and cold", wide & slow, (0,)), *((("today's storm", box, (0, 1, 2)), ("today's storm, cold", box, (0,)), ("today's storm, warm", box, (2,))) if today else ())):
        x = n[:, :, :, :, list(temps)].sum(4) * where[:, None, None, None, None]  # start, method, lead, dBZ, 3, y, x
        x = x.sum(0).reshape(*x.shape[1:5], -1) if today else np.stack([x[which == i].sum((0, 5, 6)) for i in range(len(days))], -1)  # method, lead, dBZ, 3, unit
        print(f"\n**{name}**\n\n| | " + " | ".join(f"{45 if l == 44 else l} min" for l in C.LEADS) + " |\n|" + " --- |" * 6)
        for k, t in enumerate((20, 35, 45)):
            whole = x[:, :, k]; drawn = np.einsum("...u,du->...d", whole, draws); a = csi(np.moveaxis(whole.sum(-1), 2, -1)); b = csi(np.moveaxis(drawn, 2, -1))
            if whole[0, 0, 2].sum() < 2000: print(f"| {t} dBZ: too little of it | | | | | |"); continue
            for j, m in enumerate(METHODS):
                cells = []
                for i in range(len(C.LEADS)):
                    d = b[0, i] - b[j, i]; lo, hi = np.percentile(b[j, i] if j == 0 else d, [2.5, 97.5])
                    s = whole[j, i].sum(-1); cells.append(f"{a[j, i]:.3f}" + (f" ({lo:.3f} to {hi:.3f}); hits {100 * s[0] / max(s[2], 1):.0f}, false {100 * (1 - s[0] / max(s[1], 1)):.0f} %" if j == 0 else f", net {a[0, i] - a[j, i]:+.3f} ({lo:+.3f} to {hi:+.3f})" + (" WORSE" if a[0, i] < a[j, i] and (d < 0).mean() >= .95 else "")))
                print(f"| {t} dBZ, {m} | " + " | ".join(cells) + " |")
    if today:
        tell = np.sum([z["tell"] for z in zs], 0).astype(float)
        for label, sel in (("everywhere", slice(None)), *((x, slice(i, i + 1)) for i, x in enumerate(TEMPS))):
            for k, t in enumerate((20, 35)):
                h = tell[k, sel].sum((0, 3, 4)); print(f"- {label}, {t} dBZ within the hour, said in tenths and came in %: " + "; ".join(f"{s}: {100 * h[s, 1] / h[s, 0]:.0f}" + (" (few)" if h[s, 0] < 5000 else "") for s in range(11) if h[s, 0]))

if __name__ == "__main__":
    cv2.setNumThreads(1); M.build(); what = sys.argv[1]
    if what == "now": now(sys.argv[2])
    elif what == "past": past(sys.argv[2], sys.argv[3], *([tuple(map(int, sys.argv[4].split(",")))] if len(sys.argv) > 4 else []))
    else: report(sys.argv[2], "today" in sys.argv)
