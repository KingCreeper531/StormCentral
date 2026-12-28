"""
Path 2 on whole days, from the raw files to its rows. Called by marks.py.

  python early.py <models> <work> <days.txt> <processes>     <work>/said/<day>.parquet and <day>.json each

A day: fields.py (MRMS, every 4 minutes), places.py without any truth, surroundings.py (HRRR), score.py (the kept models of the day's own fold).
What was read is thrown away as soon as the day's rows are made. Started again it goes on with the days that have none yet.
"""
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from multiprocessing import get_context

HERE = os.path.dirname(os.path.abspath(__file__))
CODE = os.path.join(HERE, "path-2", "tornado-early")
sys.path.insert(0, CODE)
# Without these, memory taken and given back all the time costs a third of the time.
MEMORY = {"MALLOC_ARENA_MAX": "1", "MALLOC_MMAP_MAX_": "0", "MALLOC_TRIM_THRESHOLD_": "8000000000", "MALLOC_TOP_PAD_": "268435456"}
SCANS = 381  # a day has so many, the 40 minutes before and the 45 after included


def whole_runs(surroundings, day):
    """The weather model's runs that can be read; surroundings.py stops at a broken or half one. The run before then counts, as in real life."""
    out = []
    for x in surroundings.run_files(day):
        try:
            surroundings.fields(x[2])
            out.append(x)
        except Exception:
            pass
    return out


def read(a):
    work, day, turn = a
    begun = time.time()
    try:
        import fields, places, surroundings

        r = fields.one((f"{work}/fields", day))
        if isinstance(r[1], str):
            return day, r[1], 0
        if os.path.exists(f"{work}/fields/pictures-{day}.parquet"):
            places.one((f"{work}/fields", f"{work}/tables", None, day))
            if turn < 2:
                surroundings.one((f"{work}/tables", f"{work}/env", day))
            else:
                every, good = surroundings.run_files, whole_runs(surroundings, day)
                surroundings.run_files = lambda d: good
                try:
                    surroundings.one((f"{work}/tables", f"{work}/env", day))
                finally:
                    surroundings.run_files = every
    except Exception as e:  # said aloud, and tried again
        return day, f"{type(e).__name__}: {e}"[:300], 0
    return day, "", round(time.time() - begun)


def score_py():
    """Path 2's score.py under another name: tornado-look has one too, which objects.py asks for."""
    import importlib.util

    s = importlib.util.spec_from_file_location("chances", os.path.join(CODE, "score.py"))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


def said(models, work, day, low):
    """The day's rows as score.py writes them, and what the archives lacked."""
    import numpy as np
    import pandas as pd
    import places

    missing = pd.read_parquet(f"{work}/fields/{day}.parquet").attrs.get("missing", 0)
    lacks = [f"path 2: {'ONLY ' if missing > SCANS * 0.05 else ''}{SCANS - missing} of {SCANS} radar grids"] if missing else []
    if not os.path.exists(f"{work}/tables/{day}.parquet"):  # no place with rotation all day
        return pd.DataFrame(columns=["t", "lat", "lon", "east", "north", "id", "blend"]), lacks, {}
    q, b = models.day(f"{work}/fields", f"{work}/tables", day), places.O.begins(day)
    q = q[(q.t >= b) & (q.t < b + 86400) & (q.blend >= low)].drop(columns="row").sort_values("t")
    air = pd.read_parquet(f"{work}/env/{day}.parquet")
    if "_age" in air and (old := float(air._age.max())) > 3.6:  # hours since the run's start; the next one comes after one to two
        lacks.append(f"path 2: the weather model's run was up to {old:.1f} hours old")
    there = float(air.e_stp_avg.notna().mean()) if "e_stp_avg" in air else 0.0
    if len(air) and there < 0.95:
        lacks.append(f"path 2: the weather model's air at ONLY {round(100 * there)} of 100 places")
    turn = pd.read_parquet(f"{work}/fields/{day}.parquet", columns=["lls_max3"]).lls_max3
    # These two show a change at NOAA that makes no error (README.md).
    return q, lacks, {"lls_max3": [round(float(x), 4) for x in np.nanpercentile(turn, (50, 90, 99))], "e_stp_avg": [round(float(x), 4) for x in np.nanpercentile(air.e_stp_avg, (50, 90, 99))] if there else []}


def main(folder, work, listed, processes):
    import torch

    score = score_py()
    torch.set_num_threads(4)
    models = score.Models(folder)
    for k in ("fields", "tables", "env", "said"):
        os.makedirs(f"{work}/{k}", exist_ok=True)
    with open(listed) as f:
        days = f.read().split()
    for turn in range(4):  # what failed gets another turn
        todo = [d for d in days if not os.path.exists(f"{work}/said/{d}.json")]
        if not todo:
            return 0
        print(len(days) - len(todo), "there,", len(todo), "to read", flush=True)
        with ProcessPoolExecutor(processes, mp_context=get_context("spawn"), max_tasks_per_child=6) as p:
            for f in as_completed([p.submit(read, (work, d, turn)) for d in todo]):
                try:
                    day, wrong, seconds = f.result()
                except Exception as e:  # a killed process takes its neighbours with it; the next turn reads them
                    print("STOPPED", type(e).__name__, flush=True)
                    continue
                if wrong:
                    print(day, "FAILED", wrong, flush=True)
                    continue
                try:
                    q, lacks, spread = said(models, work, day, score.LOW)
                except Exception as e:
                    print(day, "FAILED", f"{type(e).__name__}: {e}"[:300], flush=True)
                    continue
                q.to_parquet(f"{work}/said/{day}.parquet", index=False)
                with open(f"{work}/said/{day}.json.part", "w") as o:
                    json.dump({"rows": len(q), "seconds": seconds, "lacks": lacks, "spread": spread}, o)
                os.rename(f"{work}/said/{day}.json.part", f"{work}/said/{day}.json")
                for x in (f"fields/{day}", f"fields/pictures-{day}", f"tables/{day}", f"env/{day}"):
                    if os.path.exists(f"{work}/{x}.parquet"):
                        os.remove(f"{work}/{x}.parquet")
                print(day, len(q), "rows,", seconds, "s", flush=True)
    return int(any(not os.path.exists(f"{work}/said/{d}.json") for d in days))


if __name__ == "__main__":
    if any(os.environ.get(k) != v for k, v in MEMORY.items()):
        os.execve(sys.executable, [sys.executable, "-W", "ignore", *sys.argv], os.environ | MEMORY)
    sys.exit(main(*sys.argv[1:4], int(sys.argv[4])))
