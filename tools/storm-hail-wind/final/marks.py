"""
NOAA's chance of damaging wind, improved: for any days since August 6, 2025 (ProbSevere 3).

  FINAL=1 python marks.py <days.txt> <out.csv> [processes]      days as 2025-08-15, from 12 to 12 UTC; about 30 seconds each

Without FINAL=1 it only opens free days. Fetches ProbSevere's files itself (noaa-mrms-pds) and keeps one table a day in <out.csv>.storms/ for judge_wind.py. A row for every storm
at every second file (4 minutes): day, t (upload of the file and 30 seconds), lat, lon, east, north (m/s), id, score (the improved chance
in %), noaa (ProbWind in %). Only files uploaded by then are used; no warnings, no reports, no place, hour or season.
"""
import json
import os
import sys
from multiprocessing import Pool

import lightgbm as lgb
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import both  # noqa: E402
import outlines  # noqa: E402
import past  # noqa: E402
import reports as R  # noqa: E402
import stormrows  # noqa: E402

COLUMNS = ["day", "t", "lat", "lon", "east", "north", "id", "score", "noaa"]


def score(D, i):
    """The improved chance (%) for rows i of a day."""
    lives, before = (lgb.Booster(model_file=f"{HERE}/{f}.txt") for f in ("lives", "past"))
    c = json.load(open(f"{HERE}/curve.json"))
    x = stormrows.X.table(D)
    a = 100 * lives.predict(np.stack([x[n][i] for n in lives.feature_name()], 1).astype(np.float32), num_threads=1)
    q = pd.DataFrame({k: D.d[k] for k in past.SAME} | {"t": D.d["t"], "id": D.track})
    b = 100 * before.predict(past.columns(q)[before.feature_name()].to_numpy(np.float32)[i], num_threads=1)
    z = np.stack([both.odds(D.d["pwind"][i]), both.odds(b), both.odds(a)], 1) @ np.array(c["weights"]) + c["start"]
    return 100 / (1 + np.exp(-z))


def one(a):
    folder, day = a
    outlines.read((folder, day))
    D = outlines.Day(folder, day)
    if not len(D.first):
        return pd.DataFrame(columns=COLUMNS)
    d = D.d
    i = np.flatnonzero((d["t"] >= D.b) & (d["t"] < D.b + 86400) & ((d["t"] - D.b + 60) // 120 % 2 == 0))
    if not d["v3"][i].all():
        raise SystemExit(f"{day}: files of the old ProbSevere")
    if not len(i):
        return pd.DataFrame(columns=COLUMNS)
    return pd.DataFrame({"day": day, "t": R.O.ready(d["up"])[i], "lat": d["lat"][i], "lon": d["lon"][i], "east": np.nan_to_num(d["east"][i]), "north": -np.nan_to_num(d["south"][i]), "id": D.track[i], "score": score(D, i), "noaa": d["pwind"][i]})


if __name__ == "__main__":
    days, out = sorted(set(open(sys.argv[1]).read().split())), sys.argv[2]
    R.allowed(days)
    folder = out + ".storms"
    os.makedirs(folder, exist_ok=True)
    with Pool(int(sys.argv[3]) if len(sys.argv) > 3 else 2) as p:
        parts = []
        for k, q in enumerate(p.imap(one, [(folder, d) for d in days])):
            parts.append(q)
            print(k + 1, "of", len(days), flush=True)
    pd.concat([q for q in parts if len(q)], ignore_index=True).to_csv(out, index=False, float_format="%.5f")
