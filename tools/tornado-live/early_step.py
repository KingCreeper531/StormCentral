"""
Path 2 as it runs by itself: every four minutes one step of NOAA's grids, and what it says about every place then.

  python early_step.py <models folder> <day>               a replay of an open day by the archives' upload times, asked over stdin and stdout
  python early_step.py <models folder> live <state folder> the live stores, for proof.py; with ARCHIVE=<seconds> its clock runs so far behind

Its own process, because path 2 and path 1 were frozen with different versions of files that have the same names. All sums are made by the
frozen files in ../tornado-together/version-2/path-2; here is only what is known when.
- A step's six grids are waited for until each has the file expected for its time, at most WAIT_S after the step, or until a newer grid of its
  kind is there (then the expected one was left out). Then the older ones have to do. The frozen version knows from the archive what still comes.
- The day's places so far are linked anew each time by places.py, and only the newest step's rows go on to the weather model's air and the models.
- A day begins 40 minutes before 12 UTC with nothing before it, as in the frozen version. In those minutes two days run side by side.
- Live, every step is kept in the state folder: after a restart only the steps in between are read, and the chances are the same as without one.
- Memory: only the models of the day's own fold; the weather model's run lies on the disk and is read field by field; earlier steps are packed.
"""
import collections
import ctypes
import datetime as dt
import glob
import hashlib
import json
import os
import pickle
import re
import shutil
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
BACK_S = 7200  # live: steps older than this aren't caught up with
AT_ONCE_S = 20  # live: so long catching up goes on before path 1 has its turn
UTC = dt.timezone.utc


def score_py():
    """Path 2's score.py under another name: tornado-look has one too."""
    import importlib.util

    s = importlib.util.spec_from_file_location("chances", os.path.join(CODE, "score.py"))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


def one_fold(S, folder):
    """score.py's Models with one fold's trees and nets in memory at a time, by its own functions."""

    class One(S.Models):
        def __init__(self):
            self.trees, self.nets, self.curves = {}, {}, json.load(open(f"{folder}/curves.json"))

        def day(self, fields, tables, day):
            f = S.T.fold(day)
            if f not in self.trees:
                self.trees = {f: [S.lgb.Booster(model_file=x) for x in sorted(glob.glob(f"{folder}/trees-*-{f}.txt"))]}
                self.nets = {f: [self.net(x) for x in sorted(glob.glob(f"{folder}/net-*-{f}.pt"))]}
                assert len(self.trees[f]) == 4 and len(self.nets[f]) == 2
            return super().day(fields, tables, day)

    return One()


class Packed(dict):
    """An earlier step's coarse grids, packed: they are nearly empty, and ten steps of them take half a gigabyte."""

    def __init__(self, keep=()):
        super().__init__({k: (zlib_ng.compress(v, 1), v.dtype.str, v.shape) if hasattr(v, "nbytes") else v for k, v in dict(keep).items()})

    def __getitem__(self, k):
        v = super().__getitem__(k)
        return np.frombuffer(zlib_ng.decompress(v[0]), v[1]).reshape(v[2]) if isinstance(v, tuple) else v


class OnDisk:
    """One run of the weather model, its fields read one after the other (surroundings.at goes through them so)."""

    def __init__(self, fields, folder):
        shutil.rmtree(folder, ignore_errors=True)
        os.makedirs(folder)
        self.names, self.folder = list(fields), folder
        for n, v in fields.items():
            np.save(f"{folder}/{n}.npy", v)

    def items(self):
        for n in self.names:
            yield n, np.load(f"{self.folder}/{n}.npy")


class Archive:
    """An open day's files, all known beforehand; Early asks only for what was uploaded by now."""

    live = False

    def __init__(self, F, A, day):
        self.files, self.runs = F.Day(day).files, A.run_files(day)

    def refresh(self, now, t):
        pass


class Stores:
    """The live stores, listed again and again: only names after the last ones."""

    live = True

    def __init__(self, F, A):
        self.F, self.A, self.files, self.runs = F, A, {f: [] for f in F.FIELDS}, []
        self.asked, self.failed = {}, collections.Counter()

    def _keys(self, prefix, after=""):
        x = self.F.get(self.F.BUCKET + "/", params={"list-type": 2, "prefix": prefix, **({"start-after": after} if after else {})}).text
        for k, u in zip(re.findall("<Key>([^<]*)", x), re.findall("<LastModified>([^<]*)", x)):
            yield k, dt.datetime.fromisoformat(u.replace("Z", "+00:00")).timestamp()

    def refresh(self, now, t):
        """The grids' files from a little before the step t on, and the weather model's runs of the last hours."""
        for f, p in self.F.FIELDS.items():
            if any(x[0] > now - 60 for x in self.files[f][-1:]):
                continue
            try:
                have = {x[2]: x for x in self.files[f] if x[0] > t - 600}
                for d in sorted({dt.datetime.fromtimestamp(s, UTC).date() for s in (t - 240, now)}):
                    start = dt.datetime.fromtimestamp(t - 300, UTC)
                    q = f"CONUS/{p}/{d:%Y%m%d}/"
                    for k, up in self._keys(q, f"{q}MRMS_{p}_{start:%Y%m%d-%H%M%S}"):
                        m = re.search(r"(\d{8})-(\d{6})\.", k)
                        if m and up <= now:
                            s = dt.datetime.strptime(m[1] + m[2], "%Y%m%d%H%M%S").replace(tzinfo=UTC).timestamp()
                            have.setdefault(k, (s, up if s < up else now, k))
                self.files[f] = sorted(have.values())
            except Exception as e:
                self.failed["grids: " + type(e).__name__] += 1
        hour = now // 3600 * 3600
        for r in (hour - 3600 * k for k in range(5, -1, -1)):
            if any(x[1] == r for x in self.runs) or now < r + 2400 or now - self.asked.get(r, 0) < 60:
                continue
            self.asked[r] = now
            s = dt.datetime.fromtimestamp(r, UTC)
            k = f"hrrr.{s:%Y%m%d}/conus/hrrr.t{s:%H}z.wrfsfcf02.grib2"
            try:
                x = self.F.get(self.A.BUCKET + "/", params={"list-type": 2, "prefix": k}).text
                got = dict(zip(re.findall("<Key>([^<]*)", x), re.findall("<LastModified>([^<]*)", x)))
                if k in got and k + ".idx" in got:
                    up = dt.datetime.fromisoformat(got[k].replace("Z", "+00:00")).timestamp()
                    if r < up <= now:
                        self.runs = sorted([*self.runs, (up, r, k)])[-8:]
            except Exception as e:
                self.failed["weather model: " + type(e).__name__] += 1
        self.asked = {r: v for r, v in self.asked.items() if r > now - 86400}


class Day:
    """What one day has so far: it knows nothing from before its own beginning."""

    def __init__(self, F, b):
        self.b, self.name = b, dt.datetime.fromtimestamp(b, UTC).date().isoformat()
        self.past, self.parts, self.latest = collections.deque(maxlen=max(F.LAGS) * 60 // F.STEP), [], 0


class Early:
    def __init__(self, models, folder, disk, store, state=None):
        import fields as F
        import grids
        import places
        import surroundings as A

        import torch

        torch.set_num_threads(1)
        self.F, self.P, self.A, self.folder, self.disk, self.state = F, places, A, folder, disk, state
        self.bytes, self.used, real = {"grids": 0, "weather model": 0}, [], grids.S.get
        self.store = store(F, A)

        def get(url, **k):
            if self.store.live:
                k["timeout"] = 20
            r = real(url, **k)
            self.bytes["weather model" if "hrrr" in url else "grids"] += len(r.content)
            if "params" not in k and r.status_code in (200, 206):
                self.used.append({"name": url.split(".com/", 1)[-1] + (" " + k["headers"]["Range"] if "headers" in k else ""), "size": len(r.content), "sha256": hashlib.sha256(r.content).hexdigest(), "had": round(time.time(), 1)})
            return r

        grids.S.get = get
        S = score_py()
        self.low, self.models = S.LOW, one_fold(S, models)
        for d in ("fields", "tables", "env"):
            os.makedirs(f"{folder}/{d}", exist_ok=True)
        self.air, self.good, self.real_fields = {}, {}, A.fields
        A.fields, A.run_files = self.fields, lambda d: [x for x in self.store.runs if x[0] <= self.now and self.readable(x[2])]
        self.days, self.t, self.now = [], None, 0
        self.missing, self.spent, self.trouble = 0, collections.defaultdict(list), []

    # The weather model: a run is read once, the newest is kept.
    def readable(self, key):
        """A broken run counts as not there; only the newest is tried. Live, it is tried again after three minutes."""
        if self.good.get(key, 0) is True:
            return True
        if key != max((x for x in self.store.runs if x[0] <= self.now), default=(0, 0, ""))[2]:
            return key not in self.good
        if key in self.good and not (self.store.live and self.now > self.good[key] + 180):
            return False
        try:
            self.fields(key)
            self.good[key] = True
        except Exception as e:
            self.good[key] = self.now
            self.trouble.append("weather model: " + type(e).__name__)
        return self.good[key] is True

    def fields(self, key):
        if key not in self.air:
            a = time.time()
            self.air = {}
            self.air[key] = OnDisk(self.real_fields(key), f"{self.disk}/air")
            TRIM(0)
            self.spent["a run of the weather model"].append(time.time() - a)
        return self.air[key]

    # The steps.
    def begin(self, now):
        """Which steps come first: those after the kept ones, or the day's from its beginning, live at most BACK_S back."""
        F, step = self.F, self.F.STEP
        b = (now + F.LEAD - 43200) // 86400 * 86400 + 43200
        self.days = [Day(F, x) for x in ((b - 86400, b) if now < b else (b,))]
        first = self.days[0].b - F.LEAD
        self.t = max(first, first + (now - BACK_S - first) // step * step) if self.store.live else first
        if not self.state:
            return
        os.makedirs(self.state, exist_ok=True)
        kept = {int(os.path.basename(x)[:-5]): x for x in glob.glob(f"{self.state}/*.step")}
        for t in sorted(kept):
            try:
                with open(kept[t], "rb") as f:
                    x = pickle.load(f)
            except Exception:  # half written when it stopped
                os.remove(kept[t])
                continue
            for d in self.days:
                if d.name in x["days"]:
                    q, d.latest = x["days"][d.name]
                    if q is not None:
                        d.parts.append(q)
                    if x["keep"] is not None and t > now - BACK_S:
                        d.past.append(x["keep"])
            self.t = max(self.t, t + step)

    def keep(self, t, keep, days):
        """The step to the disk, and what no step needs any more off it."""
        f = f"{self.state}/{t:.0f}.step"
        with open(f + ".part", "wb") as o:
            pickle.dump({"keep": keep, "days": days}, o)
        os.replace(f + ".part", f)
        for x in glob.glob(f"{self.state}/*.step"):
            if int(os.path.basename(x)[:-5]) < self.days[0].b - self.F.LEAD:
                os.remove(x)
        old = f"{self.state}/{t - (max(self.F.LAGS) * 60 + self.F.STEP):.0f}.step"  # its grids aren't looked back at any more
        if os.path.exists(old):
            with open(old, "rb") as i:
                x = pickle.load(i)
            with open(old + ".part", "wb") as o:
                pickle.dump(x | {"keep": None}, o)
            os.replace(old + ".part", old)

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
        out, b = [], self.days[0].b
        for t in np.arange(b - self.F.LEAD, b + 86400, self.F.STEP):
            ups = []
            for f in self.F.FIELDS:
                x = [x[1] for x in self.store.files[f] if x[0] > t - 61]  # the expected one or a newer one
                ups.append(min(x) if x else t + WAIT_S)
            out.append(float(min(max(ups), t + WAIT_S)))
        return sorted(set(out))

    def advance(self, now):
        """All steps that can be made by now → (rows of the newest one by day, the steps' times, whether more are waiting)."""
        self.now, begun, made, more = now, time.time(), [], False
        if self.t is None:
            self.begin(now)
        self.store.refresh(now, self.t)
        say = []
        while x := self.due(now):
            if self.store.live and made and time.time() - begun > AT_ONCE_S:
                more = True
                break
            if not self.store.live and self.t >= self.days[0].b + 86400:
                break
            files, up = x
            a = time.time()
            t, _, g = self.F.prepare(self.t, files)
            if g is None and self.store.live and files["ll"] and files["ref"] and now < self.t + WAIT_S:
                self.trouble.append("grids: not read, once more")
                break
            self.spent["fetch and unpack a step"].append(time.time() - a)
            a = time.time()
            self.t += self.F.STEP
            made.append(float(t))
            if self.store.live and t >= self.days[-1].b + 86400 - self.F.LEAD:
                self.days.append(Day(self.F, self.days[-1].b + 86400))
            self.days = [d for d in self.days if t < d.b + 86400] or self.days[-1:]
            keep, days, say = None, {}, []
            if g is None:
                self.missing += 1
                days = {d.name: (None, d.latest) for d in self.days}
            else:
                for d in self.days:
                    d.latest = max(d.latest, up)
                    q, kept = self.F.step(t, d.latest, g, list(d.past), files["ll"][0])
                    keep = keep or Packed(kept)
                    del kept
                    if d.parts:
                        d.parts[-1] = d.parts[-1].drop(columns="picture", errors="ignore")
                    if q is not None:
                        d.parts.append(q)
                        say.append((d, t))
                    days[d.name] = (None if q is None else q.drop(columns="picture"), d.latest)
                for d in self.days:
                    d.past.append(keep)
                del g  # some 200 MB
                TRIM(0)
            self.spent["find places"].append(time.time() - a)
            if self.state:
                self.keep(t, keep, days)
        out = []
        if not more:
            for d, t in say:
                if t + 1200 > d.b:  # rows before the day's beginning aren't said
                    a = time.time()
                    out.append((d.name, self.said(d, t)))
                    self.spent["chances of a step"].append(time.time() - a)
        TRIM(0)
        return [x for x in out if x[1] is not None], made, more

    def said(self, D, t):
        import pandas as pd
        import pyarrow.parquet as pq

        f, d = self.folder, D.name
        for k in ("fields", "tables", "env"):
            for x in glob.glob(f"{f}/{k}/*"):
                os.remove(x)
        q = pd.concat(D.parts, ignore_index=True)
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
        x = x[(x.t >= D.b) & (x.t < D.b + 86400) & (x.blend >= self.low)].drop(columns="row")
        return x if len(x) else None

    def summary(self):
        import resource

        return {"MB over the line": {k: round(v / 1e6, 1) for k, v in self.bytes.items()}, "seconds": {k: f"{sum(v) / len(v):.2f}, at most {max(v):.2f}" for k, v in self.spent.items()}, "steps missing": self.missing, "peak memory MB": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024, "processor s": round(sum(os.times()[:2]), 1)}


def main():
    pipe, sys.stdout = os.fdopen(os.dup(1), "wb"), sys.stderr  # nothing else may write into the answers
    say = lambda x: (pickle.dump(x, pipe), pipe.flush())
    models, what, *a = sys.argv[1:]
    folder, live = f"/dev/shm/early-{os.getpid()}", what == "live"
    disk = os.path.join(a[0], "disk") if live else f"{os.environ.get('TMPDIR', '/tmp')}/early-{os.getpid()}"
    os.makedirs(disk, exist_ok=True)
    try:
        if live:
            E = Early(models, folder, disk, Stores, os.path.join(a[0], "steps"))
            say("ready")
        else:
            E = Early(models, folder, disk, lambda F, A: Archive(F, A, what))
            E.begin(dt.datetime.fromisoformat(what + "T12:00+00:00").timestamp())
            say(E.ticks())
        while line := sys.stdin.readline():
            ask = json.loads(line)
            if ask == "end":
                say(E.summary())
                break
            rows, steps, more = E.advance(ask)
            if live:
                newest = {f: max((x[0] for x in v), default=None) for f, v in E.store.files.items()} | {"weather model": max((x[1] for x in E.store.runs), default=None)}
                say({"rows": rows, "steps": steps, "more": more, "used": E.used, "trouble": E.trouble + [k for k in E.store.failed.elements()], "newest": newest})
                E.trouble.clear()
                E.store.failed.clear()
            else:
                say([q for _, q in rows])
            E.used.clear()
    finally:
        shutil.rmtree(folder, ignore_errors=True)
        shutil.rmtree(disk, ignore_errors=True)


if __name__ == "__main__":
    main()
