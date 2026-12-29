"""
Both frozen versions side by side in one program, as ../tornado-proof/LIVE-PROOF.md and LIVE-RUNNER.md want it (branch tornado-look-test).

  python proof.py replay <setup> <day> <folder> [<from hour after 12 UTC> <to>]   an open day from the archives, through the same code
  python proof.py rehearse <setup> <day> <folder> <from hour> <to>                the live program itself, its clock set back to an open day
  python proof.py trial  <setup> <folder> <trial.json>                            real weather, keeps only times, sizes and errors
  python proof.py run    <setup> <folder> <registration.json>                     the counted run
  python proof.py check  <setup>                                                  only whether every file is the frozen one

<setup>: config.json with path 1's model files, early/ with path 2's, for replays lists/<day>.parquet.
trial and run begin only from the "first day" (12 UTC) in the file they are given; without it they do nothing.

- Version 1 is path 1 alone. Version 2 is the frozen join of path 1 and path 2. Path 1 is calculated once for both.
- Each version has its own chain of files (<folder>/said/live/<version>/<day>/): one for each calculation, also without a storm or a source.
- Path 2 has its turn first, then path 1, never both at once: that holds the memory down.
- Nothing about a storm is ever printed: standard error is shut, and what goes into health.json is only the kind of a trouble.
"""
import collections
import datetime as dt
import glob
import gzip
import json
import os
import pickle
import queue
import re
import shutil
import signal
import subprocess
import sys
import threading
import time

import numpy as np
import pandas as pd

import feeds
import loop
import marks
import stamps
import window as W

HERE = os.path.dirname(os.path.abspath(__file__))
V2 = os.path.join(HERE, "..", "tornado-together", "version-2")
sys.path.insert(0, V2)
import joined  # noqa: E402
from both import at_tornado, from_early, from_loop  # noqa: E402

VERSIONS = {"1": "8557051497ab7ed2eb243f4b9f3fa6863e551d6444d0614406bf54b72d5fd472", "2": "ce794689260de01c43a58e500f8b455e61d37de448c0c73b3558dd8c58c18bc1"}
BACK_S = 1500  # so long a row can matter to the other path
SILENT_S = 120  # without a new file a calculation is written all the same
STUCK_S = 600  # without any calculation the program ends itself and is started again
EARLY_S = 240  # so long path 2 may take for one answer before it is started again
LATE_S = {"ProbSevere": 600, "storm lists": 900, "radar grids": 900, "weather model": 4 * 3600}  # from then on a source is called missing
name = lambda t: (dt.datetime.fromtimestamp(t, dt.timezone.utc) - dt.timedelta(hours=12)).date().isoformat()
kind = lambda e: re.sub(r"[^A-Za-z]", "", type(e).__name__)


class Book:
    """A chain as marks.py checks it. Only the last file is read at the start, and a file is there whole or not at all."""

    def __init__(self, folder, version):
        self.folder, self.version, self.n, self.last, self.at = f"{folder}/live/{version[:12]}", version, 0, marks.FIRST, None
        os.makedirs(self.folder, exist_ok=True)
        for x in glob.glob(f"{self.folder}/*/*.part"):
            os.remove(x)
        for d in sorted(os.listdir(self.folder), reverse=True):
            if f := sorted(glob.glob(f"{self.folder}/{d}/*.json.gz")):
                with open(f[-1], "rb") as i:
                    raw = i.read()
                q = json.loads(gzip.decompress(raw))
                self.n, self.last, self.at = q["n"], marks.sha(raw), q["begun"]
                break

    def write(self, begun, said):
        t = begun if self.at is None else max(begun, self.at)
        while True:  # one file a second at most, and never a name before the last one
            at = dt.datetime.fromtimestamp(t, dt.timezone.utc)
            f = f"{self.folder}/{name(t)}/{at:%Y%m%dT%H%M%SZ}.json.gz"
            if not os.path.exists(f):
                break
            t += 1
        raw = gzip.compress(json.dumps({"version": self.version, "n": self.n + 1, "before": self.last, "begun": round(t, 1)} | said, separators=(",", ":")).encode(), mtime=0)
        os.makedirs(os.path.dirname(f), exist_ok=True)
        with open(f + ".part", "xb") as o:
            o.write(raw)
            o.flush()
            os.fsync(o.fileno())
        os.link(f + ".part", f)  # fails if the name is there
        os.remove(f + ".part")
        self.n, self.last, self.at = self.n + 1, marks.sha(raw), t
        return len(raw)


class Early:
    """Path 2's process. It is started again if it ends or hangs; what it had is in its state folder."""

    def __init__(self, models, what, *more):
        self.args = [sys.executable, "-W", "ignore", os.path.join(HERE, "early_step.py"), models, what, *more]
        self.p, self.starts = None, 0
        self.start()

    def start(self):
        env = os.environ | {"MALLOC_ARENA_MAX": "1", "OMP_NUM_THREADS": "1", "NUMBA_NUM_THREADS": "1"}
        self.p = subprocess.Popen(self.args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env)
        self.starts += 1
        self.got = queue.Queue()
        threading.Thread(target=self._read, args=(self.p, self.got), daemon=True).start()
        self.first = self._answer(300)

    @staticmethod
    def _read(p, got):
        try:
            while True:
                got.put(pickle.load(p.stdout))
        except Exception:
            got.put(None)

    def _answer(self, seconds):
        try:
            x = self.got.get(timeout=seconds)
        except queue.Empty:
            x = None
        if x is None:
            self.stop()
            raise ChildProcessError("path 2 ended")
        return x

    def ask(self, x):
        if self.p is None:
            self.start()
        try:
            self.p.stdin.write((json.dumps(x) + "\n").encode())
            self.p.stdin.flush()
        except OSError:
            self.stop()
            raise ChildProcessError("path 2 ended")
        return self._answer(EARLY_S)

    def stop(self):
        if self.p:
            self.p.kill()
            self.p.wait()
        self.p = None


class Join:
    """The frozen join, for rows as they come: each path's rows of a day beside what the other has said until then."""

    def __init__(self):
        with open(os.path.join(V2, "line.json")) as f:
            self.folds, self.have = json.load(f)["folds"], {}

    def __call__(self, now, new):
        """new: [(who, rows of one calculation)] that came at the same moment; all are known before any looks at the others."""
        parts = []
        for who, q in new:
            for d, g in q.groupby(np.array([name(t) for t in q.t], object), sort=False):
                g = g.assign(day=d)[joined.NEED].reset_index(drop=True)
                parts.append((who, d, g))
                h = self.have.get((who, d))
                self.have[who, d] = g if h is None else pd.concat([h, g], ignore_index=True)
        out = []
        for who, d, q in parts:
            other = self.have.get(("two" if who == "one" else "one", d))
            own = q.score.to_numpy(float)
            theirs = np.full(len(q), np.nan) if other is None else joined.beside(q, other)
            line = self.folds[joined.fold(d)]
            p = joined.chance(own, theirs, line) if who == "one" else joined.chance(theirs, own, line)
            out.append(q.assign(alone=own, score=p, id=who + " " + q.id))
        self.have = {k: h for k, q in self.have.items() if len(h := q[q.t > now - BACK_S])}
        return pd.concat(out, ignore_index=True) if out else None


class Both:
    def __init__(self, feed, model, books, folder, first=0, clock=None):
        self.L = loop.Loop(feed, model, None, folder, first)
        self.clock = clock  # None in a replay: then a calculation lasts as long as the tests assume
        self.feed, self.books, self.join, self.rows, self.sizes = feed, books, Join(), [], collections.defaultdict(list)
        self.trouble, self.sources = {k: [] for k in books}, {k: [] for k in books}

    def note(self, text, versions="12"):
        for k in versions:
            self.trouble[k].append(text)

    def used(self):
        """Path 1's files count for both versions."""
        for k in self.books:
            self.sources[k] += self.feed.traffic.used
            self.trouble[k] += self.L.trouble
        self.feed.traffic.used, self.L.trouble = [], []

    def write(self, k, begun, **said):
        x = {"ended": round(self.clock() if self.clock else begun + W.O.CALC_S, 1), "clock_off": getattr(self.feed, "off", None)} | said
        self.sizes[k].append(self.books[k].write(begun, x | {"sources": self.sources[k], "trouble": self.trouble[k]}))
        self.sources[k], self.trouble[k] = [], []

    def say(self, now, begun, said, two, steps, file):
        """said: path 1's table or None; two: path 2's rows. file: whether path 1 has calculated (then version 1 writes too)."""
        self.used()
        L, least = self.L, self.L.model.say_from
        if file or self.trouble["1"]:
            storms = []
            for r in () if said is None else said[said["first"] >= least].to_dict("records"):
                n = {k: round(float(r[k]), 4) for k in L.kept if np.isfinite(r[k])}
                storms.append({"id": int(r["storm"]), "up": round(float(r["up"]), 1), "lat": round(float(r["_lat"]), 4), "lon": round(float(r["_lon"]), 4), "east": round(float(r["_east"]), 2), "north": round(float(r["_north"]), 2), "first": round(float(r["first"]), 5), "probtor": round(float(r["_ptor10"]), 1), "network": n, "second": round(float(r["second"]), 6)})
            self.write("1", begun, file=now, storms=storms)
        new = [("two", from_early(q)) for q in two if len(q)]
        if said is not None and len(q := from_loop(said, least)):
            new.append(("one", q))
        q = self.join(now, new)
        storms = [] if q is None else [{"id": r.id, "t": round(float(r.t), 1), "lat": round(float(r.lat), 4), "lon": round(float(r.lon), 4), "east": round(float(r.east), 2), "north": round(float(r.north), 2), "alone": round(float(r.alone), 6), "score": round(float(r.score), 6)} for r in q.itertuples()]
        self.write("2", begun, file=now if file else None, steps=steps, storms=storms)
        return q


def frozen(setup):
    """Whether every file of both versions is the frozen one; path 2's and the join's by version 2's own list."""
    with open(f"{V2}/frozen.json", "rb") as f:
        raw = f.read()
    if marks.sha(raw) != VERSIONS["2"]:
        raise SystemExit("version 2's frozen.json isn't the registered one")
    bad, n = [], 0
    for f, want in json.loads(raw)["sha256"].items():
        if f.startswith("net/"):
            places = [f"{setup}/{f[4:]}"]
        else:
            places = [f"{V2}/{f}"]
            if f.startswith(("path-1/tornado-look/", "path-1/tornado-proof/")):
                places.append(f"{HERE}/../{f[7:]}")  # path 1 runs from here; the copy beside version 2 is the frozen one
        for p in places:
            n += 1
            try:
                with open(p, "rb") as i:
                    good = marks.sha(i.read()) == want
            except OSError:
                good = False
            if not good:
                bad.append(os.path.relpath(p, HERE))
    if bad:
        raise SystemExit("not the frozen files: " + ", ".join(bad))
    return n


def model_of(setup):
    with open(f"{setup}/config.json") as f:
        return loop.Model(setup, json.load(f))


def replay(setup, day, folder, *h):
    with open(f"{V2}/open-days.txt") as f:
        if day not in f.read().split():
            raise SystemExit("only replays of open days")
    lo, hi = (float(x) for x in h) if h else (0, 24)
    b, begun = W.O.begins(day), time.time()
    model, feed = model_of(setup), feeds.Replay(day, f"{setup}/lists/{day}.parquet")
    early = Early(f"{setup}/early", day)
    B = Both(feed, model, {k: Book(folder, v) for k, v in VERSIONS.items()}, f"/dev/shm/live-{os.getpid()}")
    ps = set(feed.ticks(b + max(lo * 3600 - 5400, -W.PS_S), b + hi * 3600))
    out, late, pace = [], [], None
    for now in sorted(ps | {t for t in early.first if t < b + hi * 3600}):
        if os.environ.get("PACE") and now >= b + lo * 3600:
            pace = pace or time.time() - now
            time.sleep(max(0, now + pace - time.time()))
        two, said = early.ask(now), None
        if now in ps:
            for t, up, raw in feed.probsevere(now):
                B.L.now_.ps[t] = (up, W.probsevere(raw, t, up))
            B.L.scans(now)
            said = B.L.file(now)
        q = B.say(now, now, said, two, [], now in ps)
        if q is not None:
            out.append(q)
        if pace:
            late.append(time.time() - pace - now)
    second = early.ask("end")
    q = pd.concat(out, ignore_index=True)
    q[(q.t >= b + lo * 3600) & (q.t < b + hi * 3600)].to_parquet(f"{folder}/{day}.rows.parquet")
    x = {"path 1": loop.summary(B.L, time.time() - begun), "path 2": second, "KB a file": {k: f"{np.mean(v) / 1e3:.1f}, at most {max(v) / 1e3:.1f}" for k, v in B.sizes.items()}}
    if late:
        x["seconds from a file's coming to the answer"] = {"middle": round(float(np.median(late)), 1), "90 of 100": round(float(np.quantile(late, 0.9)), 1), "most": round(max(late), 1)}
    print(json.dumps(x, indent=1))


class Rehearsal(feeds.Replay):
    """An open day's files for the live program, by a clock that runs at real speed but on that day."""

    def __init__(self, day, lists, clock):
        super().__init__(day, lists)
        self.clock = self.traffic.clock = clock
        self.off, self.table = 0.0, None

    def lists(self, now):
        self.table = super().lists(now)
        return self.table


def rehearse(setup, day, folder, lo, hi):
    with open(f"{V2}/open-days.txt") as f:
        if day not in f.read().split():
            raise SystemExit("only open days")
    b = W.O.begins(day)
    back = time.time() - (b + float(lo) * 3600)
    clock = lambda: time.time() - back
    live(setup, folder, day, False, clock, Rehearsal(day, f"{setup}/lists/{day}.parquet", clock), b + float(hi) * 3600)


class Tried:
    """The trial's book: when a calculation was and how big and slow, no storm, chance or place."""

    def __init__(self, folder, version):
        self.f, self.n, self.last, self.at = f"{folder}/trial-{version[:12]}.csv", 0, marks.FIRST, None

    def write(self, begun, said):
        raw = gzip.compress(json.dumps(said, separators=(",", ":")).encode(), mtime=0)
        kinds = ";".join(sorted({safe(x) for x in said["trouble"]}))
        with open(self.f, "a") as o:
            o.write(f"{begun:.0f},{said['ended'] - begun:.1f},{len(raw)},{kinds}\n")
        self.n, self.last, self.at = self.n + 1, marks.sha(raw), begun
        return len(raw)


KINDS = ("started", "gap", "path 1", "path 2", "grids", "weather model", "stamp", "too early")


def safe(x):
    """The kind of a trouble, without radar, place or time."""
    m = re.match(r"K\w{3} \d+: (\w+)", x)
    if m:
        return "scan " + m[1]
    return next((k + (" " + m[1] if (m := re.search(r": (\w+)$", x)) else "") for k in KINDS if x.startswith(k)), "other")


class Health:
    def __init__(self, folder, books, clock):
        self.folder, self.books, self.clock, self.since, self.last = folder, books, clock, clock(), None
        self.seen, self.kinds, self.restarts, self.off = {}, collections.Counter(), 0, None

    def limit(self):
        """Whether the memory limit was ever hit, by the kernel's own count for this service."""
        try:
            with open("/proc/self/cgroup") as f:
                p = "/sys/fs/cgroup" + f.read().strip().split("::", 1)[1]
            with open(p + "/memory.events") as f:
                x = dict(line.split() for line in f)
            return int(x.get("max", 0)) + int(x.get("oom_kill", 0)) > 0
        except (OSError, IndexError, ValueError):
            return None

    def put(self, file, text):
        f = f"{self.folder}/{file}"
        with open(f + ".part", "w") as o:
            o.write(text)
        os.chmod(f + ".part", 0o644)
        os.replace(f + ".part", f)

    def write(self):
        now, day = self.clock(), lambda t: None if t is None else dt.datetime.fromtimestamp(t, dt.timezone.utc).isoformat(timespec="seconds")
        self.put("health.json", json.dumps({
            "written": day(now), "running since": day(self.since), "last calculation": day(self.last),
            "missing sources": [k for k, s in LATE_S.items() if now - max(self.seen.get(k) or 0, self.since) > s],
            "clock off, seconds": self.off, "disk free, GB": round(shutil.disk_usage(self.folder).free / 1e9, 1),
            "memory limit hit": self.limit(), "path 2 started again": self.restarts, "troubles since the start, by kind": sorted(self.kinds),
        }, indent=1))

    def heads(self, said):
        """Finished days only: version, day, number of files, last checksum."""
        lines, today = [], name(self.clock())
        have = {}
        try:
            with open(f"{self.folder}/heads.csv") as f:
                have = {tuple(x.split(",")[:2]): x for x in f.read().split("\n")[1:] if x}
        except OSError:
            pass
        for k, v in VERSIONS.items():
            for p in sorted(glob.glob(f"{said}/live/{v[:12]}/*")):
                d = os.path.basename(p)
                if d < today:
                    if (d, k) not in have:
                        f = sorted(glob.glob(f"{p}/*.json.gz"))
                        if not f:
                            continue
                        with open(f[-1], "rb") as i:
                            have[d, k] = f"{d},{k},{len(f)},{marks.sha(i.read())}"
        lines = [have[k] for k in sorted(have)]
        self.put("heads.csv", "\n".join(["day,version,files,last_sha256", *lines]) + "\n")


class Shut:
    """In the place of standard error: whatever a library prints could name a radar."""

    def write(self, _):
        pass

    def flush(self):
        pass


def live(setup, folder, first, trial, clock=time.time, feed=None, until=None, clocks=()):
    """The run. clock, feed and until are for the tests on open days."""
    journal = lambda *x: print(*x, file=sys.__stdout__, flush=True)
    said, state = f"{folder}/said", f"{folder}/state"
    for d in (said, state):
        os.makedirs(d, exist_ok=True)
    books = {k: (Tried if trial else Book)(folder if trial else said, v) for k, v in VERSIONS.items()}
    H = Health(folder, books, clock)
    model = model_of(setup)
    early = Early(f"{setup}/early", "live", state)
    B = Both(feed or feeds.Live(first), model, books, f"/dev/shm/live-{os.getpid()}", int(clock()), clock)
    B.note("started" + (f", gap of {clock() - max(b.at for b in books.values() if b.at):.0f} s" if any(b.at for b in books.values()) else ""))
    beat, end = [time.time()], threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: end.set())

    def watch():
        while not end.wait(30):
            try:
                H.off = B.feed.off
                H.write()
            except Exception:
                pass
            if time.time() - beat[0] > STUCK_S:
                journal("stopped: no calculation for ten minutes")
                early.stop()
                os._exit(3)

    journal("started")
    H.write()
    threading.Thread(target=watch, daemon=True).start()
    if clocks:
        stamps.start(f"{folder}/stamps", clocks, lambda: {k: (b.n, b.last) for k, b in books.items()}, end)
    try:
        B.L.catch_up(clock())
    except Exception as e:
        B.note("path 1, start: " + kind(e))
    beat[0], spoke, dayed = time.time(), 0, ""
    while not end.is_set() and (until is None or clock() < until):
        now, two, steps, table, file, a = clock(), [], [], None, False, time.time()
        try:
            x = early.ask(now)
            two, steps = [q for _, q in x["rows"]], x["steps"]
            B.sources["2"] += x["used"]
            for t in x["trouble"]:
                B.note(t, "2")
            H.seen["radar grids"] = min((v or 0 for k, v in x["newest"].items() if k in ("ll", "ref")), default=0)
            H.seen["weather model"] = x["newest"]["weather model"]
        except Exception as e:
            B.note("path 2: " + kind(e), "2")
            H.restarts += 1
        begun = clock()
        try:
            new = B.feed.probsevere(begun)
            if new:
                now = begun = clock()  # a file counts from when it was read here
                for t, _, raw in new:
                    B.L.now_.ps[t] = (now, W.probsevere(raw, t, now))
                    H.seen["ProbSevere"] = max(H.seen.get("ProbSevere", 0), t)
                table, file = B.L.file(now), True
                if B.feed.table is not None and len(B.feed.table):
                    H.seen["storm lists"] = B.feed.table.t.max()
        except Exception as e:
            B.note("path 1: " + kind(e))
        for k in {safe(x) for v in B.trouble.values() for x in v} | {safe(x) for x in B.L.trouble}:
            H.kinds[k] += 1
        if file or steps or two or clock() - spoke > SILENT_S:
            silent = not (file or steps or two)
            try:
                B.say(now, begun, table, two, steps, file or silent)
                H.last = spoke = clock()
                beat[0] = time.time()
            except OSError as e:  # the disk: nothing can be written down, so nothing counts
                B.note("path 1, book: " + kind(e))
        try:
            B.L.scans(clock(), time.time() + 45)
        except Exception as e:
            B.note("path 1, scans: " + kind(e))
        if name(clock()) != dayed and not trial:
            try:
                H.heads(said)
                dayed = name(clock())
            except OSError:
                pass
        end.wait(max(3, 15 - (time.time() - a)))
    end.set()
    H.write()
    early.stop()
    model.dec.close()
    shutil.rmtree(B.L.folder, ignore_errors=True)
    journal("stopped")


def main():
    what, setup, *a = sys.argv[1:]
    setup = os.path.abspath(setup)
    os.umask(0o077)
    n = frozen(setup)
    if what == "check":
        model_of(setup)
        print(n, "files of version 2 and path 1's model files are the frozen ones")
    elif what == "replay":
        os.makedirs(a[1], exist_ok=True)
        replay(setup, a[0], *a[1:])
    elif what == "rehearse":
        rehearse(setup, a[0], os.path.abspath(a[1]), *a[2:4])
    elif what in ("trial", "run"):
        folder, f = a
        with open(f) as i:
            q = json.load(i)
        if q.get("kind") != what or [q.get("version 1"), q.get("version 2")] != [VERSIONS["1"], VERSIONS["2"]]:
            raise SystemExit(f"{os.path.basename(f)} isn't a registration of these versions for this")
        clocks = q.get("stamps", [])
        if [k for k in clocks if k not in stamps.SERVICES] or what == "run" and not clocks:
            raise SystemExit("the registration has to name the time-stamping services")
        begins = W.O.begins(q["first day"])
        if time.time() < begins:
            print("waiting for the first day", flush=True)
            time.sleep(begins - time.time() + 1)
        sys.stderr = Shut()
        live(setup, os.path.abspath(folder), q["first day"], what == "trial", until=W.O.begins(q["last day"]) + 86400 if what == "trial" else None, clocks=clocks)
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main()
