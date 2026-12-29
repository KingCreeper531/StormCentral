"""TODAY.md: the same inputs from the operational ensemble (NOAA, noaa-gefs-pds), y/DATE_LEAD.npy as x/ of load.py. usage, in the data folder: today.py            2021 to 2025, every second day
                                                                        today.py 2026       the closed part: only with the pushed today-frozen.json
                                                                        today.py try DATE   one run into y-try/, to look at the program"""
import concurrent.futures as cf, datetime as dt, multiprocessing as mp, os, shutil, sys, time
import numpy as np
import get
from inputs import clean, inputs

HERE = os.path.dirname(os.path.abspath(__file__))
LEADS = [2, 3, 4, 5, 6, 7]
B = "https://noaa-gefs-pds.s3.amazonaws.com"
MEMBERS = ["gec00", "gep01", "gep02", "gep03", "gep04"]
# which file: s = quarter-degree, surface; a, b = half-degree
FROM = {**{n: "s" for n in ("cape", "cin", "srh", "pwat", "t2", "u10", "v10", "rain")}, "q2": "b", "msl": "b", **{n: "a" for n in ("u850", "v850", "u500", "v500", "t700", "t500")}}
PATH = {"s": "pgrb2sp25/{m}.t00z.pgrb2s.0p25.f{h:03}", "a": "pgrb2ap5/{m}.t00z.pgrb2a.0p50.f{h:03}", "b": "pgrb2bp5/{m}.t00z.pgrb2b.0p50.f{h:03}"}
CLOSED = [dt.date(2026, 3, 1) + dt.timedelta(i) for i in range(177)]
REPAIR = [dt.date(2021, 1, 1) + dt.timedelta(i) for i in range(0, 1820, 2)]


def fields(day, todo, pool):
    at = lambda m, k, h: f"{B}/gefs.{day:%Y%m%d}/00/atmos/" + PATH[k].format(m=m, h=h)
    hours = [(l, t, 24 * l - 6 + 6 * t) for l in todo for t in range(3)]  # 18, 00 and 06 UTC
    index = {(m, k, h): pool.submit(get.get, at(m, k, h) + ".idx") for m in MEMBERS for k in PATH for _, _, h in hours}
    out = {l: np.full((5, len(get.FIELDS), 3, len(get.IY), len(get.IX)), np.nan, "f4") for l in todo}
    jobs = []
    for m in MEMBERS:
        for l, t, h in hours:
            for n, _, what in get.FIELDS:
                k = FROM[n]
                lines = (index[m, k, h].result() or b"").decode().splitlines()
                want = f":{what}:" + (f"{h-6}-{h} hour acc fcst:" if n == "rain" else f"{h} hour fcst:")
                for i, x in enumerate(lines):
                    if want in x:
                        a, e = int(x.split(":")[1]), int(lines[i + 1].split(":")[1]) - 1 if i + 1 < len(lines) else ""
                        jobs.append(((l, MEMBERS.index(m), get.NAMES.index(n), t), pool.submit(get.load, at(m, k, h), a, e)))
                        break
    size = 0
    for (l, m, f, t), q in jobs:
        n, a = q.result()
        size += n
        if a is not None: out[l][m, f, t] = a
    for o in out.values():
        o[:, get.NAMES.index("msl")] = (o[:, get.NAMES.index("msl")] - 1e5) / 10
        o[:, get.NAMES.index("q2")] *= 1000
    return out, f"{size/1e6:.0f} MB"


def part(k, n, on, days, folder):
    with cf.ThreadPoolExecutor(24) as pool:
        for day in days[k::n]:
            todo = [l for l in LEADS if not os.path.exists(f"{folder}/{day:%Y%m%d}_{l}.npy")]
            if not todo: continue
            if shutil.disk_usage(".").free < 8e9: return print("the disk is nearly full", flush=True)
            t = time.time()
            try:
                got, said = fields(day, todo, pool)
                lost = sum(int(np.isnan(v).all((3, 4)).sum()) for v in got.values())
                if lost: raise ValueError(f"{lost} maps didn't load")
                broken = 0
                for l, v in got.items():
                    v, b = clean(v)
                    broken += b
                    x, names = inputs(v, on)
                    x[:, [i.startswith("capeshear") for i in names]] /= 100
                    x = x.astype("f2")
                    if not np.isfinite(x).all(): raise ValueError(f"day {l}: a number too large")
                    np.save(f"{folder}/tmp{k}.npy", x)
                    os.rename(f"{folder}/tmp{k}.npy", f"{folder}/{day:%Y%m%d}_{l}.npy")
                said += f", broken maps {broken}"
            except Exception as e:
                said = "FAILED " + repr(e)[:200]
            print(day, said, f"{time.time()-t:.0f} s", flush=True)


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else ""
    days, folder = REPAIR, "y"
    if what == "try":
        days, folder = [dt.date.fromisoformat(sys.argv[2])], "y-try"
        if dt.date(2021, 1, 1) <= days[0]: raise SystemExit("only a run before 2021")
    elif what == "2026":
        if os.system(f"cd {HERE} && test -f today-frozen.json && git fetch -q && git diff --quiet @{{u}} -- . && git ls-files --error-unmatch today-frozen.json"): raise SystemExit("2026 stays closed: no pushed today-frozen.json")
        days = CLOSED
    os.makedirs(folder, exist_ok=True)
    on = np.load("truth.npz")["on"]
    # a fair sample of the years first
    days = [d for i in range(11) for d in days[i::11]]
    jobs = [mp.Process(target=part, args=(k, 4, on, days, folder)) for k in range(4)]
    for j in jobs: j.start()
    for j in jobs: j.join()
