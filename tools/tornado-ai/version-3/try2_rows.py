"""
Try 2 (TRY-2.md): rows, looks and pictures. Only `teach`.

  env: RADAR=<checkout of radar-only>/tools/radar-only  PATH1=<the same checkout>  DATA=-  WORK=<folder with events/>
  python try2_rows.py day  <rows> <chances of first.py> <second/ of without.py> <looks>[,<another>] <days.txt> <out>     <day>.parquet: all rows from 0.02049 on, their truth and looks
  python try2_rows.py pack <out of day> <pairs of pair_forests.py> <to>       rows.parquet, looks.bin (5 x 72 x 72 bytes each), share.json: what is learned from and judged
"""
import json
import os
import sys
import zlib
from multiprocessing import Pool

import numpy as np
import pandas as pd

RADAR = os.environ["RADAR"]
sys.path[:0] = [RADAR]
import nets as N  # noqa: E402  (radar-only's; brings its paths)
import rows as R  # noqa: E402
import second_rows as R2  # noqa: E402
import stand_in as S  # noqa: E402
import which_days as D  # noqa: E402

B = N.other("base_a", "tornado-ahead", "base.py")
B.J = S.J  # two folders have a judge.py: the common one
READING, NEAR_MARKS = 0.02049, 0.19682 / 2


def day(a):
    x, folder, first, second, looks, out, tor = a
    if os.path.exists(f"{out}/{x}.parquet"):
        return
    b = S.J.prepare.run.begins(x)
    d = pd.read_parquet(f"{folder}/{x}.parquet", columns=["storm", "t", "lat", "lon", "east", "north"])
    d = S.J.at_tornado(d)  # whole day, as in the lists
    d["first"] = np.load(f"{first}/{x}.npy")
    if os.path.exists(f"{second}/{x}.parquet"):
        d["without"] = pd.read_parquet(f"{second}/{x}.parquet").set_index("row").second.reindex(np.arange(len(d))).to_numpy(float)
    else:  # no row had reached the second step's lower end
        assert d["first"].max() < R2.LOW, x
        d["without"] = np.nan
    d = d.assign(row=np.arange(len(d)), day=x, begun=d.t + R.CALC_S)
    d = d[(d["first"] >= READING) & (d.begun >= b) & (d.begun < b + 86400)].sort_values(["storm", "t"], kind="stable").reset_index(drop=True)
    d = B.label((d.assign(t=d.begun), tor)).assign(t=d.t) if len(d) else d.assign(y=0, who="", ahead=np.nan)
    f = [f"{q}/{x}.parquet" for q in looks if os.path.exists(f"{q}/{x}.parquet")]
    assert len(f) == 1, (x, f)
    g = pd.read_parquet(f[0])
    at, km, az = np.full((len(d), 3), -1), np.full(len(d), np.nan), np.full(len(d), np.nan)
    if len(d) and "a" in g:  # as nets.py
        g = g.sort_values("start", kind="stable").reset_index(drop=True)
        pic, start, end = g.a.map(lambda q: isinstance(q, bytes)).to_numpy(), g.start.to_numpy(float), g.end.to_numpy(float)
        by = {k: v.index.to_numpy() for k, v in g.groupby("storm")}
        for i, (storm, t) in enumerate(zip(d.storm, d.t)):
            j = by.get(storm)
            if j is None:
                continue
            j = j[pic[j] & (end[j] + N.READY_S <= t)]
            if not len(j) or start[j[-1]] < t - N.OLD_S:
                continue
            new = j[-1]
            for n, back in enumerate((0, 360, 720)):
                at[i, n] = new if not n else (lambda v: j[v] if v >= 0 and j[v] != new else -1)(N.nearest(start[j], start[new] - back, 180))
            km[i], az[i] = g.km[new], g.az[new]
    d.assign(l0=at[:, 0], l1=at[:, 1], l2=at[:, 2], km=km, az=az, file=f[0]).to_parquet(f"{out}/{x}.part", index=False)
    os.rename(f"{out}/{x}.part", f"{out}/{x}.parquet")


def drawn(d):
    """tornado-ahead/pick.py's draw: which rows teach."""
    r, take = np.random.default_rng(0), []
    for _, g in d[d.y == 1].groupby(["day", "storm"], sort=True):
        got = []
        for i in r.permutation(len(g)):
            if len(got) < 5 and all(abs(g.t.iloc[i] - g.t.iloc[j]) >= 300 for j in got):
                got.append(i)
        take += list(g.index[got])
    o = d[d.y == 0].sort_values(["day", "storm", "t"], kind="stable")
    o = o.assign(half=o.t // 1800)
    share = []
    for k, n in ((o["first"] < 0.05, 1800), (o["first"] >= 0.05, 5100)):
        q = o[k]
        q = q.iloc[r.permutation(len(q))].drop_duplicates(["day", "storm", "half"])
        take += list(q.index[:n])
        share.append(min(n, len(q)) / len(q))
    return np.isin(np.arange(len(d)), take), share


if __name__ == "__main__":
    what, *a = sys.argv[1:]
    if what == "day":
        folder, first, second, looks, listed, out = a
        os.makedirs(out, exist_ok=True)
        days = D.may_know(open(listed).read().split())
        tor = D.tornadoes(os.environ["WORK"])
        b = {x: S.J.prepare.run.begins(x) for x in days}
        with Pool(4) as p:
            p.map(day, [(x, folder, first, second, looks.split(","), out, [q for q in tor if q["t1"] > b[x] - 7200 and q["t0"] < b[x] + 93600]) for x in days], chunksize=1)
        print(len(days), "days")
        raise SystemExit
    folder, pairs, to = a
    os.makedirs(to, exist_ok=True)
    days = D.may_know([f[:-8] for f in sorted(os.listdir(folder)) if f.endswith(".parquet")])
    d = pd.concat([pd.read_parquet(f"{folder}/{x}.parquet") for x in days], ignore_index=True)
    q = pd.concat([pd.read_parquet(f"{pairs}/{x}.parquet").assign(day=x).drop(columns="first") for x in days], ignore_index=True)
    d = d.merge(q, on=["day", "row"], how="left", validate="one_to_one")
    assert d.f0.notna().all()
    d["learn"], share = drawn(d)  # drawn first, looked for afterwards, as in tornado-ahead
    d["judge"] = (d.without >= NEAR_MARKS) & (d.y >= 0)
    json.dump(share, open(f"{to}/share.json", "w"))
    open(f"{to}/days.txt", "w").write("\n".join(days) + "\n")
    say = {"days": len(days), "drawn": int(d.learn.sum()), "near the marks": int(d.judge.sum())}
    d = d[(d.learn | d.judge) & (d.l0 >= 0)].reset_index(drop=True)
    n, at = 0, d[["l0", "l1", "l2"]].to_numpy(copy=True)
    with open(f"{to}/looks.bin", "wb") as o:
        for f, g in d.groupby("file", sort=True):
            k, z = g.index.to_numpy(), at[g.index.to_numpy()]
            need = np.unique(z[z >= 0])
            p = pd.read_parquet(f, columns=["start", "a"]).sort_values("start", kind="stable").a
            for i in need:
                b = zlib.decompress(p.iat[i])
                assert len(b) == 5 * 72 * 72
                o.write(b)
            at[k] = np.where(z >= 0, n + np.searchsorted(need, z), -1)
            n += len(need)
    d[["l0", "l1", "l2"]] = at
    d.drop(columns="file").to_parquet(f"{to}/rows.parquet", index=False)
    say |= {"rows with a look": len(d), "to learn from": int(d.learn.sum()), "of them yes": int((d.learn & (d.y == 1)).sum()), "judged": int(d.judge.sum()), "pictures": n, "share": share}
    print(json.dumps(say))
