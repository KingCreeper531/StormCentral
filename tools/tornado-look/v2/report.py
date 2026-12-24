"""
Ways to learn (cv.py) before the common judge (../../tornado-proof/judge.py), on whole days none of them has learned from.

  python report.py <work> <table folder> <scores> <list of days> <way>… [--full]
"""
import importlib.util
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd

import objects as O
import train as T

PROOF = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tornado-proof")
sys.path.insert(1, PROOF)
# The common judge, not this folder's older one of the same name.
_spec = importlib.util.spec_from_file_location("common_judge", os.path.join(PROOF, "judge.py"))
J = sys.modules["common_judge"] = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(J)

A_DAY = 25  # rows are kept down to about so many storms a day


def said(folder, scores, way, ds, files=1):
    """Our marks, put where a listed storm's tornado usually is, as the judge does with ProbTor there (PLACE=list: the list's own place)."""
    from table import smoothed

    def one(d):
        t = T.Table(folder, d, ["_track", "_t", "_up", "_lat", "_lon", "_east", "_north"])
        v = np.load(f"{scores}/{way}-{d}.npy").astype(float)
        return t, smoothed(t, v, files) if files > 1 else v

    with ThreadPoolExecutor(4) as ex:
        got = list(ex.map(one, ds))
    # The level that so many storms a day reach.
    top = np.concatenate([np.maximum.reduceat(v, np.flatnonzero(np.r_[True, np.diff(t.track) != 0])) for t, v in got if len(v)])
    low = np.sort(top)[::-1][min(len(top) - 1, A_DAY * 2 * len(ds))]
    out = []
    for d, (t, v) in zip(ds, got):
        k = np.flatnonzero(v >= low)
        out.append(pd.DataFrame({"day": d, "t": t.c["_up"][k] + O.CALC_S, "lat": t.c["_lat"][k], "lon": t.c["_lon"][k], "east": t.c["_east"][k], "north": t.c["_north"][k], "score": v[k], "id": t.track[k].astype(str)}))
    out = pd.concat(out, ignore_index=True)
    return out if os.environ.get("PLACE") == "list" else J.at_tornado(out)


def strong(r):
    """The rules' strong level: smallest of right ÷ 25, found ÷ 20, found EF2+ ÷ 40 as large as can be."""
    m, y, a, e = (r.n["mine"][i].sum(1) for i in range(4))
    w = np.nan_to_num(np.minimum.reduce([J.share(y, m) / 25, J.share(a, r.all.sum()) / 20, J.share(e, r.strong.sum()) / 40]))
    return int(np.flatnonzero(w >= w.max() - 1e-9)[-1]), float(w.max())


def at_found(n, total, goal):
    f = J.share(n[2].sum(1), total)
    k = np.flatnonzero(f >= goal)
    return int(k[-1]) if len(k) else int(np.argmax(f))


def show(name, r):
    on = np.ones(len(r.days))
    one = lambda s, k: (lambda x: f"{x['marks_a_day']:5.2f} a day  right {x['right']:4.1f} {x['right_range']}  found {x['found']:4.1f}  EF2+ {x['ef2']}  ahead {x['minutes_ahead']}" + (f"  no warning {x['right_marks_before_or_without_a_warning'][0]} of {x['right_marks_before_or_without_a_warning'][1]}" if s != "warnings" else ""))(r.row(s, k, on * (r.there if s.startswith("probtor") else 1)))
    ks, w = strong(r)
    print(f"{name}\n  at 20 found   {one('mine', at_found(r.n['mine'], r.all.sum(), 20))}\n  strong {r.grid[ks]:.3f}  {one('mine', ks)}   weakest limit at {w:.2f}")
    for m in (1.5, 3, 5, 8):
        k = int(np.argmin(np.abs(r.n["mine"][0].mean(1) - m)))
        x = [r.against(k, s, on) for s in ("probtor", "probtor_listed", "tvs")]
        print(f"  {one('mine', k)}\n      right marks a day more than ProbTor {x[0]['difference_a_day']} {x[0]['range']}, listed {x[1]['difference_a_day']} {x[1]['range']}  ({x[0]['right_marks'][0]:.0f} : {x[0]['right_marks'][1]:.0f} : {x[1]['right_marks'][1]:.0f})")
    return ks


def others(r):
    on = np.ones(len(r.days))
    for s in J.BASE:
        for k in ([at_found(r.n[s] * r.there, (r.all * r.there).sum(), 20), int(np.flatnonzero(J.PROBTOR == 30)[0])] if s.startswith("probtor") else [0]):
            x = r.row(s, k, on * (r.there if s.startswith("probtor") else 1))
            print(f"{J.NAMES[s]:26s} {J.PROBTOR[k] if s.startswith('probtor') else '':4} {x['marks_a_day']:5.2f} a day  right {x['right']:4.1f} {x['right_range']}  found {x['found']:4.1f} {x['found_range']}  EF2+ {x['ef2']}  ahead {x['minutes_ahead']}  no warning {x['right_marks_before_or_without_a_warning']}")


if __name__ == "__main__":
    work, folder, scores, listed, *ways = sys.argv[1:]
    have = set(T.days(folder))
    ds = [d for d in sorted(T.allowed(open(listed).read().split())) if d in have and os.path.exists(f"{work}/said/{d}.parquet")]
    print(len(ds), "days")
    for i, w in enumerate(ways):
        way, _, k = w.partition("@")
        r = J.judge(work, ds, said(folder, scores, way, ds, int(k or 1)), {"strong": 9.0})
        if not i:
            others(r)
        show(w, r)
        sys.stdout.flush()
