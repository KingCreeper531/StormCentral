"""The last hour's temperature was missing for the blocks that begin at half past: 641 of the notifications of 2021 and 2022 and 961 of
those of 2026 counted as neither cold nor warm. Fetches those hours and counts the same limits again.
python temps.py <folder>     writes learn-temps.txt and test-temps.txt; learn.txt and test.txt stay as they came out"""
import contextlib
import importlib.util
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, path))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


F = sys.argv[1]
J, first = load("way_judge", "judge.py"), load("first", "../storm-over-you/get.py")
for half in ("learn", "test"):
    c, e = pd.read_pickle(f"{F}/cases-{half}-before.pkl")
    h = c.t.dt.round("h")
    gone = sorted(set(h[c.temp.isna()]))
    with ThreadPoolExecutor(4) as p:
        list(p.map(lambda t: first.hrrr(F, dict(t=str(t))), gone))
    for t, ix in c[c.temp.isna()].groupby(h).groups.items():
        c.loc[ix, "temp"], c.loc[ix, "zero"] = J.ground(f"{F}/hrrr/{t:%Y%m%d%H}.grib2", c.lat[ix].to_numpy(), c.lon[ix].to_numpy())
    pd.to_pickle((c, e), f"{F}/cases-{half}.pkl")
    with open(f"{HERE}/{half}-temps.txt", "w") as f, contextlib.redirect_stdout(f):
        print(len(gone), "hours fetched; still without a temperature:", int(c.temp.isna().sum()))
        J.main(c, e, half, None if half == "learn" else dict(lines="liquid 5 or 50 F or flash 20 miles from the storm", told="liquid 10 or flash 20 miles from the storm"))
