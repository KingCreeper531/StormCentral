"""
Version 2, the joined list: everything it says about storms on whole days (12 to 12 UTC), from public sources only.

  python marks.py <days.txt> <out.csv> --net <folder> --work <folder> [--one <version 1's rows.csv>] [--processes 4] [--open]

Path 1 is version 1 as it is frozen (path-1/, its own marks.py, final model); --one takes the rows it has already made for these days. Path 2 is
early.py. joined.py makes one list of both by the frozen line (line.json). README.md says what --net holds; every file's SHA-256 is checked.
Reads no tornadoes, reports or warnings. Restartable: the same command goes on where it stopped.
Without --open only open days are taken that are free for tests (no closed day, none of the 307 days, nothing after 2025). Only the keeper uses it.

Columns: day, t (seconds since 1970, calculation included), lat, lon, east, north (m/s), score, id ("one …" from path 1, "two …" from path 2).
What the archives lacked stands in <out.csv>.lacks (empty: nothing); path 1 doesn't say it itself, see README.md.
"""
import argparse
import hashlib
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
FIRST = "2023-01-01"
ROUND = {"lat": 3, "lon": 3, "east": 1, "north": 1, "score": 5}


def sha(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def main():
    a = argparse.ArgumentParser()
    a.add_argument("days")
    a.add_argument("out")
    a.add_argument("--model", default="final", choices=["final"])  # there is only one; the keeper's runner names it
    a.add_argument("--net", required=True)
    a.add_argument("--work", required=True)
    a.add_argument("--one")
    a.add_argument("--processes", type=int, default=4)
    a.add_argument("--open", action="store_true")
    a = a.parse_args()
    import pandas as pd

    import joined

    with open(os.path.join(HERE, "files.json")) as f:
        for name, want in json.load(f).items():
            if sha(os.path.join(a.net, name)) != want:
                raise SystemExit(f"{name} isn't the file version 2 was made with")
    with open(a.days) as f:
        days = sorted(set(f.read().split()))
    with open(os.path.join(HERE, "open-days.txt")) as f:
        free = set(f.read().split())
    if not days or days[0] < FIRST or not (a.open or set(days) <= free):
        raise SystemExit("days that aren't open for a test")
    work = os.path.abspath(a.work)
    os.makedirs(f"{work}/two", exist_ok=True)
    listed, took, begun = f"{work}/both-days.txt", {}, time.time()
    with open(listed, "w") as f:
        f.write("\n".join(days) + "\n")
    env = {k: v for k, v in os.environ.items() if k not in ("DAYS", "PAST", "ONLY_TREES", "EVERYTHING", "MODELS", "SEED", "OPEN", "TRUTH", "LABELS", "READ", "PYTHONPATH")}
    # Compiled copies come from the checked files and from nowhere else.
    env |= {"PYTHONPYCACHEPREFIX": f"{work}/compiled", "NUMBA_CACHE_DIR": f"{work}/compiled"}

    def step(name, *command):
        t = time.time()
        subprocess.run([sys.executable, "-W", "ignore", *map(str, command)], check=True, env=env)
        took[name] = round(time.time() - t)

    if not a.one:
        a.one = f"{work}/one.csv"
        if not os.path.exists(a.one):
            step("path 1", os.path.join(HERE, "path-1", "tornado-ai", "both-places", "marks.py"), listed, a.one + ".part", "--model", "final", "--work", work, "--net", a.net, "--processes", a.processes, *(["--open"] if a.open else []))
            os.rename(a.one + ".part", a.one)
    step("path 2", os.path.join(HERE, "early.py"), os.path.join(a.net, "early"), f"{work}/two", listed, a.processes)

    one = pd.read_csv(a.one, dtype={"day": str, "id": str}, keep_default_na=False)
    with open(os.path.join(HERE, "line.json")) as f:
        folds = json.load(f)["folds"]
    out, lacks = [], []
    for d in days:
        two = pd.read_parquet(f"{work}/two/said/{d}.parquet").rename(columns={"blend": "score"}).assign(day=d)
        two["id"] = two.id.astype("int64").astype(str) if len(two) else ""
        # As in the table the line was learned and counted with: a place at the very edge of the 10 km would else fall to the other side.
        two["t"] = two.t.astype(float).round()
        for c, n in ROUND.items():
            two[c] = two[c].astype(float).round(n).astype("float32")
        out.append(joined.join(one[(one.day == d) & (one.score > 0)].reset_index(drop=True), two.reset_index(drop=True), d, folds))
        with open(f"{work}/two/said/{d}.json") as f:
            lacks += [f"{d}: {x}" for x in json.load(f)["lacks"]]
    out = pd.concat([q for q in out if len(q)] or out[:1], ignore_index=True)
    out.round({"t": 1, "lat": 4, "lon": 4, "east": 2, "north": 2, "score": 6}).to_csv(a.out, index=False)
    with open(a.out + ".lacks", "w") as f:
        f.write("".join(x + "\n" for x in lacks))
    print(json.dumps({"days": len(days), "rows": len(out), "seconds": took, "all": round(time.time() - begun), "lacks": lacks}))


if __name__ == "__main__":
    main()
