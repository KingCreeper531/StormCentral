"""
Try 7a (PACKAGE.md, the order): T as it is fixed, at the same chance of the list that is left after try 6. 2 or more pairs of 100 in the middle, or T ends.

  env: RADAR=<checkout of radar-only>/tools/radar-only  PATH1=<the same checkout>  DATA=-  WORK=<folder with events/>
  python try7a.py say   <work folder of the frozen chain> <T/> <out.parquet>            T's word for every radar-only row from 0.02049 on: day, row, T1..T3 (a seed's mean of five), T. No outcome
  python try7a.py count <out of try6_match.py> <out of say> <the list left after try 6, from try6_brake.py count> <folder with events/> [rows.parquet, for counting again]

A row of version 2 has the T, A and W of the radar-only row that try6_match.py gave it. Pairs as in try 5 of RULE.md: from half the list's level at 2.7 marks a day on,
one row with a tornado touching down 3 to 30 minutes later and one without, log odds of the list at most 0.2 apart; every tornado and every storm and half hour weighs the
same; less the list's own share in the same pairs. The place is the list's.
"""
import json
import os
import sys
import zlib
from multiprocessing import get_context

import numpy as np
import pandas as pd

sys.path.insert(0, os.environ["RADAR"])
HERE = os.path.dirname(os.path.abspath(__file__))
_nets = []


def nets(folder):
    import torch

    import nets as N

    torch.set_num_threads(1)
    if not _nets:
        import hashlib

        said = dict(reversed(l.split()) for l in open(f"{folder}/SHA256"))
        for s in (1, 2, 3):
            for f in range(5):
                name = f"T{s}-{f}.pt"
                assert hashlib.sha256(open(f"{folder}/{name}", "rb").read()).hexdigest() == said[name], name
                n = N.A.network(18, 4)
                n.load_state_dict(torch.load(f"{folder}/{name}"))
                _nets.append(n.eval())
    return _nets


def one(a):
    """As nets.py for network A, but the first chance goes in as it is, because T has learned with the radar-only one."""
    day, work, folder = a
    import nets as N
    import second_rows as R2

    A = N.A
    d = R2.chosen(day, f"{work}/rows", f"{work}/first")
    d = d[d["first"] >= N.READING].sort_values(["storm", "t"]).reset_index(drop=True)
    out = pd.DataFrame({"day": day, "row": d.row, "T1": np.nan, "T2": np.nan, "T3": np.nan})
    g = pd.read_parquet(f"{work}/looks/{day}.parquet")
    if not len(d) or "a" not in g:
        return out
    g = g.sort_values("start", kind="stable").reset_index(drop=True)
    pic, start, end = g.a.map(lambda b: isinstance(b, bytes)).to_numpy(), g.start.to_numpy(float), g.end.to_numpy(float)
    by, at = {k: v.index.to_numpy() for k, v in g.groupby("storm")}, np.full((len(d), 3), -1)
    for i, (storm, t) in enumerate(zip(d.storm, d.t)):
        k = by.get(storm)
        if k is None:
            continue
        j = k[pic[k] & (end[k] + N.READY_S <= t)]
        if not len(j) or start[j[-1]] < t - N.OLD_S:
            continue
        new = j[-1]
        for n, b in enumerate((0, 360, 720)):
            at[i, n] = new if not n else (lambda v: j[v] if v >= 0 and j[v] != new else -1)(N.nearest(start[j], start[new] - b, 180))
    k = np.flatnonzero(at[:, 0] >= 0)
    if len(k):
        need = np.unique(at[at >= 0])
        x = np.stack([np.frombuffer(zlib.decompress(g.a.iat[i]), np.uint8).reshape(5, A.N, A.N) for i in need])
        i, new = np.where(at >= 0, np.searchsorted(need, at), -1)[k], g.iloc[at[k, 0]]
        m = d.iloc[k][["east", "north", "first"]].assign(km=new.km.to_numpy(), az=new.az.to_numpy()).reset_index(drop=True)
        m["first"] = m["first"].astype(float).clip(1e-5, 1 - 1e-5)
        q, side, km = A.numbers(m, i), A.beam(m), ((m.km.to_numpy(float) - 75) / 40).astype(np.float32)
        z = np.array([A.predict(n, x, i, q, side, km, 3) for n in nets(folder)]).reshape(3, 5, -1).mean(1)
        out.loc[k, ["T1", "T2", "T3"]] = z.T
    return out


def count(matched, said, listed, folder, rows=None):
    os.environ.setdefault("PATH1", os.path.join(os.environ["RADAR"], "..", ".."))
    import try6_brake as B6
    import nets as N

    base = N.other("base_a", "tornado-ahead", "base.py")
    P = N.other("pairs_a", "tornado-ahead", "pairs.py")
    base.J, P.NEAR = B6.S.J, 0.2
    m = pd.read_parquet(matched)
    l = pd.read_parquet(listed, columns=["n", "day", "t", "id", "lat", "lon", "east", "north", "score"])
    assert not l.n.duplicated().any() and len(l) == len(m)
    m = l.merge(m[["n", "row31", "storm31", "A", "W"]], on="n", how="left", validate="one_to_one")
    s = pd.read_parquet(said)
    m = m.merge(s.assign(T=s[["T1", "T2", "T3"]].mean(axis=1)), left_on=["day", "row31"], right_on=["day", "row"], how="left")
    d = B6.Data.__new__(B6.Data)
    d.begin = {x: B6.S.J.prepare.run.begins(x) for x in B6.DAYS}
    d.tor = B6.truth(folder, m.assign(score=1 / (1 + np.exp(-m.score))))
    d.near = {x: [q for q in d.tor if q["t1"] > b - 7200 and q["t0"] < b + 93600] for x, b in d.begin.items()}
    d.path = {x: B6.S.J.path(v) for x, v in d.near.items()}
    _, level = d.count(l)
    p = 1 / (1 + np.exp(-level))
    half = np.log((p / 2) / (1 - p / 2))
    q = m[m.score >= half].reset_index(drop=True)
    b = q.day.map(d.begin)
    q = q[(q.t >= b) & (q.t < b + 86400)]
    print(f"level {p:.4f}; {len(q)} rows from half of it on, {q['T'].notna().sum()} of them with T")
    q = pd.concat([base.label((g.reset_index(drop=True), d.near[x])) for x, g in q.groupby("day")], ignore_index=True)
    if rows:  # for counting again
        q[["n", "day", "t", "id", "y", "who", "score", "T", "T1", "T2", "T3", "A", "W"]].to_parquet(rows, index=False)
    big = pd.Series([x["day"] for x in d.tor]).value_counts().index[:3]
    for name, k in (("NEAR THE MARKS (this decides)", np.ones(len(q), bool)), ("without the three biggest days", ~q.day.isin(big).to_numpy())):
        w = q[k & (q.y >= 0).to_numpy() & q[["T", "A", "W"]].notna().all(axis=1).to_numpy()].reset_index(drop=True)  # the same rows for all voices
        yes = (w.y == 1).to_numpy()
        key = np.where(yes, w.who.astype(str), w.day + "/" + w.id + "/" + (w.t // 1800).astype(int).astype(str))
        weight = 1 / pd.Series(key).groupby(key).transform("size").to_numpy()
        block = ((pd.to_datetime(w.day) - pd.Timestamp(min(B6.DAYS))).dt.days // P.BLOCK).to_numpy()
        old = w.score.to_numpy(float)
        part = {c: P.wins(old, w[c].to_numpy(float), yes, weight, block) for c in ("score", "T", "T1", "T2", "T3", "A", "W")}
        own, own_ = P.counted(part["score"], P.drawn(block.max() + 1))
        print(f"{name}: {yes.sum()} rows with a tornado to come ({w.who[yes].nunique()} tornadoes, {w.day[yes].nunique()} days), {(~yes).sum()} without; the list's own share {own:.1f}")
        for c in ("T", "T1", "T2", "T3", "A", "W"):
            v, v_ = P.counted(part[c], P.drawn(block.max() + 1))
            r = np.percentile(v_ - own_, [0.5, 5, 95, 99.5])
            print(f"  {c}: {v - own:+.1f}   90% {r[1]:+.1f} to {r[2]:+.1f}   99% {r[0]:+.1f} to {r[3]:+.1f}" + ((" : T GOES ON" if v - own >= 2 else " : T ENDS HERE") if c == "T" and "decides" in name else ""))


if __name__ == "__main__":
    what, *a = sys.argv[1:]
    if what == "say":
        work, folder, out = a
        days = sorted(open(os.path.join(HERE, "days-308.txt")).read().split())
        with get_context("fork").Pool(4) as p:
            r = pd.concat(p.map(one, [(d, work, folder) for d in days], chunksize=1), ignore_index=True)
        r.astype({"row": "int64"}).to_parquet(out, index=False)
        print(r.day.nunique(), "days", len(r), "rows; with T, of 100:", round(100 * r.T1.notna().mean(), 1))
    else:
        count(*a)
