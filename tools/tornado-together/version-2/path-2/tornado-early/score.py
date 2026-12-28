#!/usr/bin/env python3
"""
Chances for days nothing was learned from, by models that learn.py and net.py kept (env MODELS). Each day by its own fold's models.

  python score.py <models> <fields> <tables> <list of days> <out folder>              one <day>.parquet each: t, lat, lon, east, north, id, blend
  python score.py <models> <fields> <tables> <list of days> check <everything.parquet>   beside chances made while learning ("EVERYTHING=1 net.py blend")

The truth isn't read. (Make the tables with an empty <work> in places.py, then it isn't even in them.)
"""
import glob, json, os, sys

import lightgbm as lgb
import numpy as np
import pandas as pd
import pyarrow.parquet as pq
import torch

import learn as L
import net as N
import places
import train as T

LOW = 0.01


class Models:
    def __init__(self, folder):
        self.trees = {f: [lgb.Booster(model_file=x) for x in sorted(glob.glob(f"{folder}/trees-*-{f}.txt"))] for f in range(5)}
        self.nets = {f: [self.net(x) for x in sorted(glob.glob(f"{folder}/net-*-{f}.pt"))] for f in range(5)}
        self.curves = json.load(open(f"{folder}/curves.json"))
        assert {len(v) for v in self.trees.values()} == {4} and {len(v) for v in self.nets.values()} == {2} and len(self.curves) == 10

    def net(self, file):
        m = N.small()
        m.load_state_dict(torch.load(file, weights_only=True))
        return m.eval()

    def day(self, fields, tables, day):
        f = T.fold(day)
        names = self.trees[f][0].feature_name()
        assert all(m.feature_name() == names for m in self.trees[f])
        t = L.load(tables, day, [*names, "_seen", "_lat", "_lon", "_east", "_north", "_row", "_track"])
        q = pd.DataFrame({c[1:]: t.column(c).to_numpy() for c in ("_row", "_seen", "_lat", "_lon", "_east", "_north", "_track")}).rename(columns={"seen": "t", "track": "id"})
        if not len(q):
            return q.assign(blend=[])
        x = np.stack([t.column(c).to_numpy() for c in names], 1).astype(np.float32)
        p = [m.predict(x, num_threads=4) for m in self.trees[f]]
        p = np.mean([np.where(a > 0.002, a, 0.001) for a in p], 0).clip(1e-5, 1 - 1e-5)
        odds, o = np.log(p / (1 - p)), np.full(len(q), np.nan)
        c = pq.read_table(f"{fields}/pictures-{day}.parquet", columns=["row", "picture"]).to_pandas()
        c = c[c.row.isin(q.row)]
        if len(c):
            a = np.frombuffer(b"".join(c.picture), np.uint8).reshape(-1, 4, 32, 32)
            with torch.no_grad():
                v = np.mean([np.concatenate([m(N.ready(a[k : k + 1024]))[:, 0].numpy() for k in range(0, len(a), 1024)]) for m in self.nets[f]], 0)
            o = q.row.map(dict(zip(c.row, v))).to_numpy(float)
        w, n = self.curves[f"{f} with"], self.curves[f"{f} without"]
        z = np.where(np.isnan(o), n[0] + n[1] * odds, w[0] + w[1] * odds + w[2] * np.nan_to_num(o))
        return q.assign(blend=1 / (1 + np.exp(-z)))


if __name__ == "__main__":
    models, fields, tables, listed, out = sys.argv[1:6]
    torch.set_num_threads(4)
    m, days = Models(models), open(listed).read().split()
    if out == "check":
        e = pd.read_parquet(sys.argv[6], columns=["day", "row", "score"])
        e["day"], worst = e.day.astype(str), 0
        for d in days:
            q = m.day(fields, tables, d).merge(e[e.day == d], on="row", how="outer")
            off = abs(q.blend - q.score).max() if len(q) else 0
            worst = max(worst, off if off == off and q.blend.notna().all() and q.score.notna().all() else 1)
            print(d, len(q), "rows, farthest apart", off, flush=True)
        print("farthest of all", worst)
        sys.exit(int(worst > 1e-4))
    os.makedirs(out, exist_ok=True)
    for d in days:
        o = f"{out}/{d}.parquet"
        if not os.path.exists(o):
            q, b = m.day(fields, tables, d), places.O.begins(d)
            q = q[(q.t >= b) & (q.t < b + 86400) & (q.blend >= LOW)].drop(columns="row").sort_values("t")
            q.to_parquet(o, index=False)
            print(d, "done", flush=True)
