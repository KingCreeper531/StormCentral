"""
Path 2 as it would run by itself: every four minutes one step of NOAA's grids, and what it says about every place then.

  python early_step.py <models folder> <day>     asked by both.py over stdin and stdout; a replay of an open day by the archives' upload times

Its own process, because path 2 and path 1 were frozen with different versions of files that have the same names. All sums are made by the
frozen files in ../tornado-together/version-2/path-2; here is only what is known when.
- A step's six grids are waited for until each has the file expected for its time, at most WAIT_S after the step, or until a newer grid of its kind is there (then the expected one was left out). Then the older ones have to do.
- The day's places so far are linked anew each time by places.py, and only the newest step's rows go on to the weather model's air and the models.
- Nothing is on a disk but in /dev/shm, and of a day only what the next step needs.
"""
import collections
import ctypes
import glob
import json
import os
import pickle
import sys
import time

import numpy as np
from zlib_ng import zlib_ng

HERE = os.path.dirname(os.path.abspath(__file__))
V2 = os.path.join(HERE, "..", "tornado-together", "version-2")
CODE = os.path.join(V2, "path-2", "tornado-early")
sys.path.insert(0, CODE)
TRIM = ctypes.CDLL("libc.so.6").malloc_trim
WAIT_S = 360  # the grids come within 2 minutes; on 2023-03-31 they took a slower way for hours: 312 to 324 s


def score_py():
    """Path 2's score.py under another name: tornado-look has one too."""
    import importlib.util

    s = importlib.util.spec_from_file_location("chances", os.path.join(CODE, "score.py"))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


class Packed(dict):
    """An earlier step's coarse grids, packed: they are nearly empty, and ten steps of them take half a gigabyte."""

    def __init__(self, keep):
        super().__init__({k: (zlib_ng.compress(v, 1), v.dtype, v.shape) if hasattr(v, "nbytes") else v for k, v in keep.items()})

    def __getitem__(self, k):
        v = super().__getitem__(k)
        return np.frombuffer(zlib_ng.decompress(v[0]), v[1]).reshape(v[2]) if isinstance(v, tuple) else v


class Early:
    def __init__(self, models, day, folder):
        import fields as F
        import grids
        import places
        import surroundings as A

        import torch

        torch.set_num_threads(1)
        self.F, self.P, self.A = F, places, A
        self.bytes, real = {"grids": 0, "weather model": 0}, grids.S.get

        def get(url, **k):
            r = real(url, **k)
            self.bytes["weather model" if "hrrr" in url else "grids"] += len(r.content)
            return r

        grids.S.get = get
        S = score_py()
        self.low, self.models = S.LOW, S.Models(models)
        self.day, self.folder, self.b = day, folder, places.O.begins(day)
        for d in ("fields", "tables", "env"):
            os.makedirs(f"{folder}/{d}", exist_ok=True)
        self.store, self.t = F.Day(day), self.b - F.LEAD
        self.runs, self.air, self.good = A.run_files(day), {}, {}
        self.real_fields = A.fields
        A.fields, A.run_files = self.fields, lambda d: [x for x in self.runs if x[0] <= self.now and self.readable(x[2])]
        self.past, self.parts, self.latest, self.now = collections.deque(maxlen=max(F.LAGS) * 60 // F.STEP), [], 0, 0
        self.missing, self.spent = 0, collections.defaultdict(list)

    # The weather model: a run is read once, the newest is kept.
    def readable(self, key):
        """A broken run counts as not there; only the newest is tried."""
        if key in self.good:
            return self.good[key]
        if key != max((x for x in self.runs if x[0] <= self.now), default=(0, 0, ""))[2]:
            return True
        try:
            self.fields(key)
            self.good[key] = True
        except Exception:
            self.good[key] = False
        return self.good[key]

    def fields(self, key):
        if key not in self.air:
            a = time.time()
            self.air[key] = self.real_fields(key)
            self.air = {key: self.air[key]}
            self.spent["a run of the weather model"].append(time.time() - a)
        return self.air[key]

    def due(self, now):
        """The next step's files and when they were all there, or None if it has to wait."""
        out, up, whole = {}, 0, True
        for f in self.F.FIELDS:
            have = [x for x in self.store.files[f] if x[1] <= now and self.t - 200 < x[0] <= self.t + 59]
            out[f] = max(have) if have else None
            up = max(up, out[f][1] if have else 0)
            if not have or out[f][0] <= self.t - 61:
                newer = [x[1] for x in self.store.files[f] if x[1] <= now and x[0] > self.t + 59]
                whole &= bool(newer)
                up = max(up, min(newer, default=0))
        if whole:
            return out, up
        return (out, self.t + WAIT_S) if now >= self.t + WAIT_S else None

    def ticks(self):
        """When each of the day's steps can be made (a replay knows it beforehand; it only sets the clock by it)."""
        out, keep = [], self.t
        while self.t < self.b + 86400:
            ups = []
            for f in self.F.FIELDS:
                x = [x[1] for x in self.store.files[f] if x[0] > self.t - 61]  # the expected one or a newer one
                ups.append(min(x) if x else self.t + WAIT_S)
            out.append(min(max(ups), self.t + WAIT_S))
            self.t += self.F.STEP
        self.t = keep
        return sorted(set(out))

    def advance(self, now):
        """All steps that can be made by now → [rows of one step]: the newest only, if several came at once."""
        self.now, made = now, []
        while self.t < self.b + 86400 and (x := self.due(now)):
            files, up = x
            a = time.time()
            t, _, g = self.F.prepare(self.t, files)
            self.spent["fetch and unpack a step"].append(time.time() - a)
            a = time.time()
            self.t += self.F.STEP
            if g is None:
                self.missing += 1
                continue
            self.latest = max(self.latest, up)
            q, keep = self.F.step(t, self.latest, g, list(self.past), files["ll"][0])
            self.past.append(Packed(keep))
            del g, keep  # some 200 MB
            TRIM(0)
            self.spent["find places"].append(time.time() - a)
            if self.parts:
                self.parts[-1] = self.parts[-1].drop(columns="picture", errors="ignore")
            if q is not None:
                self.parts.append(q)
            made.append((t, self.latest, q))
        out = []
        for k, (t, up, q) in enumerate(made):
            if q is not None and k == len(made) - 1:
                a = time.time()
                out.append(self.said(t))
                self.spent["chances of a step"].append(time.time() - a)
        return [x for x in out if x is not None]

    def said(self, t):
        import pandas as pd
        import pyarrow.parquet as pq

        f, d = self.folder, self.day
        for k in ("fields", "tables", "env"):
            for x in glob.glob(f"{f}/{k}/*"):
                os.remove(x)
        q = pd.concat(self.parts, ignore_index=True)
        q = q.assign(row=np.arange(len(q)))
        q.loc[q.t == t, ["row", "t", "lat", "lon", "picture"]].dropna(subset="picture").to_parquet(f"{f}/fields/pictures-{d}.parquet")
        q.drop(columns="picture").to_parquet(f"{f}/fields/{d}.parquet", compression=None)
        self.P.one((f"{f}/fields", f"{f}/tables", None, d))
        table = pq.read_table(f"{f}/tables/{d}.parquet")
        table = table.filter(table.column("_t").to_numpy() == t)
        if not table.num_rows:
            return None
        pq.write_table(table, f"{f}/tables/{d}.parquet")
        try:
            self.A.one((f"{f}/tables", f"{f}/env", d))
        except AttributeError:  # no run of the weather model at all: the file is written by then, without the air
            if not os.path.exists(f"{f}/env/{d}.parquet"):
                raise
        x = self.models.day(f"{f}/fields", f"{f}/tables", d)
        x = x[(x.t >= self.b) & (x.t < self.b + 86400) & (x.blend >= self.low)].drop(columns="row")
        return x if len(x) else None

    def summary(self):
        import resource

        return {"MB over the line": {k: round(v / 1e6, 1) for k, v in self.bytes.items()}, "seconds": {k: f"{sum(v) / len(v):.2f}, at most {max(v):.2f}" for k, v in self.spent.items()}, "steps missing": self.missing, "peak memory MB": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024, "processor s": round(sum(os.times()[:2]), 1)}


if __name__ == "__main__":
    pipe, sys.stdout = os.fdopen(os.dup(1), "wb"), sys.stderr  # nothing else may write into the answers
    say = lambda x: (pickle.dump(x, pipe), pipe.flush())
    folder = f"/dev/shm/early-{os.getpid()}"
    E = Early(sys.argv[1], sys.argv[2], folder)
    say(E.ticks())
    try:
        while line := sys.stdin.readline():
            ask = json.loads(line)
            say(E.summary() if ask == "end" else E.advance(ask))
            if ask == "end":
                break
    finally:
        import shutil

        shutil.rmtree(folder, ignore_errors=True)
