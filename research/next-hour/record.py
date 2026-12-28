"""How good is it, hour after hour? One estimate an hour as the app shows it, held against the radar that followed.

    record.py keep <pending> <data>    once an hour (.github/workflows/next-hour-record.yml): fetches the newest estimate, counts those whose hour is over
    record.py report <data>            what came of it so far; the ranges come from drawing whole days again

Rules, written before the first count (28 December 2026):
1. Counted are the cells of 0.02 degrees where the estimate gives a chance: not where it was there already, not where no radar looks.
   It came when any of the 30 scans up to an hour later (one every 2 minutes, two may be missing) has 20 dBZ (rain) or 35 (storms).
2. Said against came: for each tenth from 0 to 10, how many cells said it and in how many it came.
3. Against "the picture only moves": the last scan carried along with the storms (country.py's motion), a yes where any of the 30 steps has it.
   Ours is a yes from 4 in 10 on, for both: the best and all but the best step on 25 days of 2025. Score: hits / (hits + misses + false alarms).
4. One day is one storm or two. Nothing is claimed before there are 30 days, and the hours of a day are drawn together.
Rain here is radar echo; nobody looks whether it reaches the ground. An hour that GitHub or a source left out is a gap, never a zero.

In <data>, one file a day and one line an hour: {"time": seconds, "rain" and "storms": {"said": [[cells, came], ...], "moves": [hits, yes, came]}}.
"""
import calendar, glob, gzip, json, os, sys, time, urllib.request
import cv2, numpy as np
import country as C, mrms

API, YES, KINDS = "https://app.stormcentralwx.com/api/next-hour", 4, (("rain", 20, 0), ("storms", 35, 4))

def ask(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "next-hour-record"}), timeout=60) as r: return r.read()

def scans(last, minutes):
    """The scans these minutes after `last`, None for one that's missing."""
    have = {}
    for day in sorted({time.strftime("%Y%m%d", time.gmtime(last + 60 * m)) for m in (min(minutes) - 2, max(minutes) + 2)}):
        have |= {calendar.timegm(time.strptime(day, "%Y%m%d")) + s: k for s, k in mrms.listing(day, "MergedBaseReflectivityQC_00.50").items()}
    for m in minutes:
        s = min(have, key=lambda s: abs(s - last - 60 * m), default=None)
        try: yield C.shrink(*mrms.packed(mrms.get(mrms.S3 + have[s]))) if s is not None and abs(s - last - 60 * m) <= 60 else None
        except gzip.BadGzipFile: yield None  # (an OSError as well, but asking again brings the same file)
        except OSError: raise  # not to be had now: the next hour asks again
        except Exception: yield None  # cut off or damaged, in whatever way

def count(last, cells):
    before = [q for q in scans(last, (-30, -20, -10, 0))]
    if any(q is None for q in before): return None
    before = [np.where(q == 255, 0, q).astype(np.uint8) for q in before]
    flow, steps = C.motion(before), tuple(range(2, 61, 2))
    came, moves, unseen = (np.zeros((C.H, C.W), np.uint8) for _ in range(3))  # the strongest of the hour
    for shift in C.shifts(flow, steps).values():
        sx, sy = C.places(shift, 0, C.H, 0, C.W)
        moves = np.maximum(moves, C.window(before[3], sx, sy, 0, 0, cv2.BORDER_CONSTANT).astype(np.uint8))
    for q in scans(last, steps):
        if q is None: unseen += 1; continue
        unseen += q == 255; came = np.maximum(came, np.where(q == 255, 0, q))
    row = {"time": last}
    for name, level, up in KINDS:
        says = cells >> up & 15; ok = (says <= 10) & (unseen <= 2); yes, there = moves[ok] >= 2 * level, came[ok] >= 2 * level
        n, hit = (np.bincount(v, minlength=11).tolist() for v in (says[ok], says[ok][there]))
        row[name] = {"said": [list(p) for p in zip(n, hit)], "moves": [int((yes & there).sum()), int(yes.sum()), int(there.sum())]}
    return row if sum(n) else None

def rows(data): return [json.loads(l) for f in sorted(glob.glob(f"{data}/hours/*/*.jsonl")) for l in open(f)]

def keep(pending, data):
    os.makedirs(pending, exist_ok=True)
    done, began = {r["time"] for r in rows(data)}, time.time()
    try:
        new = json.loads(ask(API)); name = f"{int(new['time'])}.bin"
        # One of each clock hour, however often this is started: the first.
        hours = {t // 3600 for t in done} | {int(os.path.basename(f)[:-4]) // 3600000 for f in glob.glob(f"{pending}/*.bin")}
        if int(new["time"]) // 3600000 not in hours:
            blob = ask(f"{API}/{name}")
            with open(f"{pending}/{name}", "wb") as f: f.write(blob if blob[:2] == b"\x1f\x8b" else gzip.compress(blob, 6))
    except Exception as e: print(f"::warning::No estimate to keep this hour: {e!r}")
    for f in sorted(glob.glob(f"{pending}/*.bin")):
        last = int(os.path.basename(f)[:-4]) // 1000
        # Its file goes only once its line is safe on the branch.
        if last in done or time.time() - last > 2 * 86400: os.remove(f); continue
        if time.time() < last + 3840: continue
        if time.time() - began > 480: break  # what's counted still has to be saved within the job's time
        try: row = count(last, np.frombuffer(gzip.decompress(open(f, "rb").read()), np.uint8).reshape(C.H, C.W))
        except Exception as e: print(f"::warning::{last} isn't counted yet: {e!r}"); continue
        if row is None: print(f"::warning::{last} can't be counted: scans are missing"); continue
        to = f"{data}/hours/{time.strftime('%Y-%m/%d', time.gmtime(last))}.jsonl"; os.makedirs(os.path.dirname(to), exist_ok=True)
        with open(to, "a") as out: out.write(json.dumps(row, separators=(",", ":")) + "\n")
        print(time.strftime("%Y-%m-%d %H:%M", time.gmtime(last)), {k: f"{sum(c for _, c in row[k]['said'][YES:])} of {row[k]['moves'][2]} found" for k, _, _ in KINDS})
    # Once a day at most, so that nobody is mailed every hour.
    if (r := rows(data)) and time.time() - r[-1]["time"] > 3 * 86400 and time.gmtime().tm_hour == 15: print("::error::Nothing was counted for three days."); sys.exit(1)

def report(data):
    r = rows(data); days = sorted({x["time"] // 86400 for x in r}); at = np.array([days.index(x["time"] // 86400) for x in r]); rng = np.random.default_rng(1)
    draws = np.stack([np.ones(len(days), int)] + [np.bincount(rng.integers(len(days), size=len(days)), minlength=len(days)) for _ in range(2000)])
    print(f"{len(r)} estimates on {len(days)} days" + (" (too few to claim anything)" if len(days) < 30 else ""))
    show = lambda v, k: f"{v[0]:.{k}f} ({np.percentile(v[1:], 2.5):.{k}f} to {np.percentile(v[1:], 97.5):.{k}f})"
    for name, _, _ in KINDS:
        by = lambda v: draws @ np.stack([np.array(v)[at == i].sum(0) for i in range(len(days))]).reshape(len(days), -1).astype(float)
        said = by([x[name]["said"] for x in r]).reshape(-1, 11, 2); hits, yes, there = by([x[name]["moves"] for x in r]).T
        n, h = said[:, YES:].sum(1).T; ours, moved = h / np.maximum(n + there - h, 1), hits / np.maximum(yes + there - hits, 1)
        print(f"\n{name}: ours {show(ours, 3)}, only moving {show(moved, 3)}, ours minus moving {show(ours - moved, 3)}\nsaid and came, %: " + "; ".join(f"{10 * k}: {show(100 * said[:, k, 1] / np.maximum(said[:, k, 0], 1), 0)}" for k in range(11) if said[0, k, 0]))

if __name__ == "__main__":
    keep(*sys.argv[2:4]) if sys.argv[1] == "keep" else report(sys.argv[2])
