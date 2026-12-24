"""
Reads days on a machine of its own and hands them over: a list of days in, one file a day out.

  python day.py <folder> <list of days>                                     reads them
  python day.py check <folder> <day> <folder with the same day read before> compares every column of every table

A day's file is <day>.tar with four Parquet tables: fields (fields.py), pictures (fields.py), table (places.py), env (surroundings.py).
The truth isn't in it: `_y` and `_lead` stay empty until take.py fills them in, so no list of tornadoes is needed here.
Started again it goes on where it was. Closed days, compare days and days that aren't free are refused.
"""
import io
import os
import sys
import tarfile
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from multiprocessing import get_context

HERE = os.path.dirname(os.path.abspath(__file__))
PARTS = {"fields": "fields/{}.parquet", "pictures": "fields/pictures-{}.parquet", "table": "tables/{}.parquet", "env": "env/{}.parquet"}
# Without these, memory taken and given back all the time costs a third of the time.
MEMORY = {"MALLOC_ARENA_MAX": "1", "MALLOC_MMAP_MAX_": "0", "MALLOC_TRIM_THRESHOLD_": "8000000000", "MALLOC_TOP_PAD_": "268435456"}
words = lambda f: open(os.path.join(HERE, f)).read().split()


def whole(a):
    folder, day = a
    s, tar = time.time(), f"{folder}/{day}.tar"
    try:
        if not os.path.exists(tar):
            import fields, places, surroundings

            r = fields.one((f"{folder}/fields", day))
            if isinstance(r[1], str):
                return day, r[1]
            files = {k: f"{folder}/{p.format(day)}" for k, p in PARTS.items()}
            if not os.path.exists(files["pictures"]):
                return day, "no place at all"
            places.one((f"{folder}/fields", f"{folder}/tables", None, day))
            surroundings.one((f"{folder}/tables", f"{folder}/env", day))
            with tarfile.open(tar + ".part", "w") as t:
                for k, f in files.items():
                    t.add(f, f"{day}/{k}.parquet")
            os.rename(tar + ".part", tar)
        for f in (f"{folder}/{p.format(day)}" for p in PARTS.values()):
            if os.path.exists(f):
                os.remove(f)
    except Exception as e:  # said aloud, and tried again at the next start
        return day, f"{type(e).__name__}: {e}"[:300]
    return day, round(time.time() - s)


def check(folder, day, before):
    import numpy as np
    import pandas as pd

    bad = 0
    with tarfile.open(f"{folder}/{day}.tar") as t:
        for k, p in PARTS.items():
            a, b = pd.read_parquet(io.BytesIO(t.extractfile(f"{day}/{k}.parquet").read())), pd.read_parquet(f"{before}/{p.format(day)}")
            other = [] if list(a) == list(b) and len(a) == len(b) else ["columns or rows"]
            for c in [c for c in a if c in b and len(a) == len(b) and c not in ("_y", "_lead")]:
                x, y = a[c], b[c]
                if not ((x == y).all() if c == "picture" else np.array_equal(x.to_numpy(float), y.to_numpy(float), equal_nan=True)):
                    other.append(c)
            print(k, len(a), "rows,", a.shape[1], "columns:", "the same" if not other else f"DIFFERENT {other[:9]}")
            bad += bool(other)
    return bad


if __name__ == "__main__":
    if sys.argv[1] == "check":
        sys.exit(check(*sys.argv[2:5]))
    if any(os.environ.get(k) != v for k, v in MEMORY.items()):
        os.execve(sys.executable, [sys.executable, "-W", "ignore", *sys.argv], os.environ | MEMORY)
    folder, listed = sys.argv[1], open(sys.argv[2]).read().split()
    for k in ("fields", "tables", "env"):
        os.makedirs(f"{folder}/{k}", exist_ok=True)
    never = set(words("closed-days.txt")) | set(words("../tornado-proof/compare-days.txt"))
    if wrong := [d for d in listed if d in never or d not in set(words("../tornado-proof/free-days.txt"))]:
        sys.exit(f"not to be read: {wrong[:5]}")
    for turn in range(4):  # what failed gets another turn
        todo = [d for d in listed if not os.path.exists(f"{folder}/{d}.tar")]
        print(len(listed) - len(todo), "there,", len(todo), "to read", flush=True)
        failed = 0
        with ProcessPoolExecutor(int(os.environ.get("PROCESSES", 4)), mp_context=get_context("spawn"), max_tasks_per_child=6) as p:
            for k, f in enumerate(as_completed([p.submit(whole, (folder, d)) for d in todo])):
                r = f.result()
                failed += isinstance(r[1], str) and r[1] != "no place at all"
                print(k + 1, "/", len(todo), *r, flush=True)
        if not failed:
            break
    sys.exit(min(failed, 1))
