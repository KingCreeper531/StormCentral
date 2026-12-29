"""
Path 2's live store and its kept state, tried on an open day: its questions carry that day's times, the stores answer with what was there then.

  python test_restart.py <setup> <day> <rows.parquet of a whole replay> <work folder> [<begin at hour> <until>]

1. Begun cold, with two hours read back: from when on are its chances those of the program that ran all day?
2. Killed in the middle and begun again 20 minutes later from its state folder: its rows afterwards have to be the same to the last digit.
"""
import datetime as dt
import json
import os
import shutil
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def main():
    setup, day, whole, work, *h = sys.argv[1:]
    from proof import V2, Early

    if day not in open(f"{V2}/open-days.txt").read().split():
        raise SystemExit("only open days")
    lo, hi = (float(x) for x in h) if h else (11, 15)
    b = dt.datetime.fromisoformat(day + "T12:00+00:00").timestamp()
    ask = lambda e, now: e.ask(now)

    def run(e, begin, end):
        out, now = [], begin
        while now < end:
            x = ask(e, now)
            out += [q.assign(said=now) for _, q in x["rows"]]
            if x["trouble"]:
                print("trouble", x["trouble"])
            now += 0 if x["more"] else 20
        return out

    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(work)
    begin, stop, end = (b + x * 3600 for x in (lo, (lo + hi) / 2, hi))
    e = Early(f"{setup}/early", "live", f"{work}/a")
    first = run(e, begin, stop)
    e.stop()
    shutil.copytree(f"{work}/a", f"{work}/b")
    e = Early(f"{setup}/early", "live", f"{work}/a")  # begun again at once
    a = pd.concat(first + run(e, stop, end), ignore_index=True)
    e.stop()
    e = Early(f"{setup}/early", "live", f"{work}/b")  # begun again after 20 minutes
    c = pd.concat(run(e, stop + 1200, end), ignore_index=True)
    e.stop()
    x = a[a.said >= stop + 1500].merge(c, on=["t", "id", "lat", "lon"], how="outer", indicator=True, suffixes=("", "_2"))
    x = x[(x.t >= c.t.min() + 1)]
    print("after a stop of 20 minutes:", len(x), "rows,", (x._merge != "both").sum(), "without a partner, chances at most", abs(x.blend - x.blend_2).max(), "apart")
    w = pd.read_parquet(whole)
    w = w[w.id.str.startswith("two")]
    lines = []
    for q in a.itertuples():
        d = np.hypot((w.lat - q.lat) * 111.2, (w.lon - q.lon) * 111.2 * np.cos(np.radians(q.lat))) + 1e3 * (abs(w.t - q.t) > 1.5)
        k = d.idxmin()
        lines.append(((q.t - begin) / 60, abs(w.alone[k] - q.blend) if d[k] < 0.3 else np.nan))
    m, off = np.array(lines).T
    print("cold start with two hours read back; minutes since the start, rows, without a partner, equal within 0.001, largest difference")
    for i in range(0, int((hi - lo) * 60), 30):
        k = (m >= i) & (m < i + 30)
        if k.any():
            print(f"  {i:4d} {k.sum():5d} {np.isnan(off[k]).sum():4d} {(off[k] <= 0.001).sum():5d}  {np.nanmax(np.r_[0, off[k]]):.4f}")
    print(json.dumps({"rows": len(a)}))


if __name__ == "__main__":
    main()
