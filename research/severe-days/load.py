"""The full run's inputs: x/DATE_LEAD.npy (point x input, 16 bit) for days 2 to 7, learning years first, then the choosing years. Each part of the list is a
fair sample of the years. Finished pieces go to saved/ (see keep.py). usage, in the data folder: load.py"""
import concurrent.futures as cf, datetime as dt, multiprocessing as mp, os, shutil, sys, time
import numpy as np
import get
from inputs import inputs

LEADS = [2, 3, 4, 5, 6, 7]
every = lambda a, b, n: [a + dt.timedelta(i) for i in range(0, (b - a).days + 1, n)]
spread = lambda l, k=11: [x for i in range(k) for x in l[i::k]]
LEARN = spread(every(dt.date(2000, 1, 1), dt.date(2014, 12, 25), 3))
CHOOSE = spread(every(dt.date(2015, 1, 1), dt.date(2016, 12, 25), 2))


def part(k, on):
    with cf.ThreadPoolExecutor(24) as pool:
        for day in (LEARN + CHOOSE)[k::4]:
            todo = [l for l in LEADS if not os.path.exists(f"x/{day:%Y%m%d}_{l}.npy")]
            if not todo: continue
            if shutil.disk_usage(".").free < 11e9: return print("the disk is nearly full", flush=True)
            t = time.time()
            try:
                fields, said = get.fields(day, todo, pool)
                for l, v in fields.items():
                    x, names = inputs(v, on)
                    x[:, [n.startswith("capeshear") for n in names]] /= 100  # to fit in 16 bits
                    np.save(f"x/tmp{k}.npy", x.astype("f2"))
                    os.rename(f"x/tmp{k}.npy", f"x/{day:%Y%m%d}_{l}.npy")
            except Exception as e:
                said = "FAILED " + repr(e)[:200]
            print(day, said, f"{time.time()-t:.0f} s", flush=True)


if __name__ == "__main__":
    os.makedirs("x", exist_ok=True)
    on = np.load("truth.npz")["on"]
    jobs = [mp.Process(target=part, args=(k, on)) for k in range(4)]
    for j in jobs: j.start()
    for j in jobs: j.join()
