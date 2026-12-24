"""
The candidate "net-line": everything it says about storms on whole days (12 to 12 UTC), from public sources only.

  python marks.py <days.txt> <out.csv> [--model exam|final] [--work <folder>] [--net <folder>] [--processes 4] [--open]

Reads no tornadoes, reports or warnings. Fetches the radars' storm lists (Iowa State), NOAA's ProbSevere files and the first tilts of the
radar volumes it wants to see. Restartable: the same command goes on where it stopped. --net: the folder with decode.cjs and more.onnx
(README.md says how to make them); their SHA-256 is checked. Closed days are refused without --open, which only the keeper uses.

Columns: day, t (seconds since 1970, calculation included), lat, lon, east, north (m/s), score, id. The place is where a listed storm's
tornado usually is (the common judge's at_tornado). levels.json has the score of the strong level.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
V2 = os.path.join(HERE, "..", "..", "tornado-look", "v2")
PICK = 0.01  # the network looks at a storm from this chance on
LOW = 0.004  # below this chance a storm gets no look and no mark (stack.py)


def sha(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def line(model, x):
    """The second step: a logistic regression on squeezed and scaled values (train.Line)."""
    import numpy as np

    x = np.sign(x) * np.log1p(np.abs(x))
    x = np.where(np.isnan(x), model["mid"], x)
    x = np.clip((x - model["mean"]) / np.array(model["sd"]), -5, 5)
    return 1 / (1 + np.exp(-(x @ np.array(model["weights"]) + model["constant"])))


def main():
    a = argparse.ArgumentParser()
    a.add_argument("days")
    a.add_argument("out")
    a.add_argument("--model", default="final", choices=["exam", "final"])
    a.add_argument("--work", default="work")
    a.add_argument("--net", default="net")
    a.add_argument("--processes", type=int, default=4)
    a.add_argument("--open", action="store_true")
    a = a.parse_args()
    if a.open:
        os.environ["OPEN"] = "1"
    os.environ["TRUTH"] = "none"
    sys.path.insert(0, V2)
    import numpy as np
    import pandas as pd

    import lists
    import train as T

    with open(os.path.join(HERE, "files.json")) as f:
        for name, want in json.load(f).items():
            if sha(os.path.join(a.net, name)) != want:
                raise SystemExit(f"{name} isn't the file this candidate was made with")
    with open(os.path.join(HERE, f"second-{a.model}.json")) as f:
        second = json.load(f)
    with open(a.days) as f:
        days = sorted(set(f.read().split()))
    if T.allowed(days) != days:
        raise SystemExit("closed days in the list")
    w = lambda *p: os.path.join(a.work, *p)
    for d in ("lists", "ps", "tables", "first", "looks", "joined"):
        os.makedirs(w(d), exist_ok=True)
    took, begun = {}, time.time()

    def step(name, *command):
        t = time.time()
        subprocess.run([sys.executable, os.path.join(V2, command[0]), *map(str, command[1:])], check=True, env=os.environ | {"THREADS": str(a.processes)})
        took[name] = round(time.time() - t)

    def listed(name, ds):
        with open(w(name), "w") as f:
            f.write("\n".join(ds) + "\n")
        return w(name)

    t = time.time()
    for d in days:
        if lists.day(w("lists"), d) is not None:
            time.sleep(1.5)
    took["lists"] = round(time.time() - t)
    both = sorted({x for d in days for x in (d, str(dt.date.fromisoformat(d) + dt.timedelta(1)))})
    step("probsevere", "fetch.py", w("ps"), listed("utc.txt", both), a.processes)
    ds = listed("days.txt", days)
    step("tables", "chains.py", a.work, w("tables"), ds, a.processes)
    here = T.days(w("tables"), ds)  # days without a single rotating storm have no table
    import lightgbm as lgb

    model, t = lgb.Booster(model_file=os.path.join(HERE, f"first-{a.model}.txt")), time.time()
    names = model.feature_name()
    for d in here:
        np.save(w("first", f"all-{d}.npy"), model.predict(T.Table(w("tables"), d, names).x(names), num_threads=a.processes).astype(np.float32))
    took["first step"] = round(time.time() - t)
    if not os.path.exists(w("jobs.json")):
        step("which scans", "scan.py", "jobs", w("tables"), ds, w("first"), "all", PICK, w("jobs.json.part"))
        os.rename(w("jobs.json.part"), w("jobs.json"))
    step("network", "scan.py", "run", w("jobs.json"), w("looks"), os.path.join(a.net, "decode.cjs"), os.path.join(a.net, "more.onnx"), a.processes)
    step("join", "netjoin.py", w("looks"), w("tables"), w("joined"), ds, w("tables"), w("first"), PICK)
    import report as R

    t, out = time.time(), []
    for d in here:
        c = T.Table(w("tables"), d, ["_track", "_up", "_lat", "_lon", "_east", "_north", "_ptor10"]).c
        p, z = np.load(w("first", f"all-{d}.npy")).astype(float), np.load(w("joined", f"{d}.npz"))
        k = np.flatnonzero(p >= LOW)
        q = np.clip(p[k], 1e-5, 1 - 1e-5)
        x = {"first": np.log(q / (1 - q)), "ptor10": np.nan_to_num(c["_ptor10"][k])} | {n: z[n][k].astype(float) for n in second["names"][2:]}
        v = line(second, np.stack([x[n] for n in second["names"]], 1).astype(np.float32))
        out.append(pd.DataFrame({"day": d, "t": c["_up"][k] + R.O.CALC_S, "lat": c["_lat"][k], "lon": c["_lon"][k], "east": c["_east"][k], "north": c["_north"][k], "score": v, "id": c["_track"][k].astype(str)}))
    out = pd.concat(out, ignore_index=True) if out else pd.DataFrame(columns=["day", "t", "lat", "lon", "east", "north", "score", "id"])
    R.J.at_tornado(out).round({"t": 1, "lat": 4, "lon": 4, "east": 2, "north": 2, "score": 6}).to_csv(a.out, index=False)
    took["marks"] = round(time.time() - t)
    print(json.dumps({"days": len(days), "rows": len(out), "seconds": took, "all": round(time.time() - begun)}))


if __name__ == "__main__":
    main()
