"""
Version 2 as it would run live: path 1's loop (loop.py), path 2's step (early_step.py) in a process beside it, and the frozen join of both.

  python both.py replay <config.json> <net folder> <day> <lists/day.parquet> <out.parquet> [<from hour after 12 UTC> <to>]

Replays of open days only (version-2/open-days.txt); there is no live run in here. PACE=1: at real speed from the first hour asked for.
A row is written as it is said, with the wall clock's delay after the moment it counts from. compare_both.py lays the rows beside the frozen version's.
"""
import json
import os
import pickle
import subprocess
import sys
import threading
import time

import numpy as np
import pandas as pd

import feeds
import loop
import marks
import window as W

HERE = os.path.dirname(os.path.abspath(__file__))
V2 = os.path.join(HERE, "..", "tornado-together", "version-2")
sys.path.insert(0, os.path.join(HERE, "..", "tornado-proof"))
sys.path.insert(0, V2)
import joined  # noqa: E402

ROUND = {"lat": 3, "lon": 3, "east": 1, "north": 1, "score": 5}  # path 2's rows, as in version-2/marks.py
BACK_S = 1500


def at_tornado(d):
    """The common judge's, loaded by its path: tornado-look has a judge.py too."""
    import importlib.util

    s = importlib.util.spec_from_file_location("common_judge", os.path.join(HERE, "..", "tornado-proof", "judge.py"))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    globals()["at_tornado"] = m.at_tornado
    return m.at_tornado(d)


class Beside:
    """Path 2's process. ask() doesn't wait; answers come with take()."""

    def __init__(self, models, day):
        env = os.environ | {"MALLOC_ARENA_MAX": "1", "OMP_NUM_THREADS": "1", "NUMBA_NUM_THREADS": "1"}
        self.p = subprocess.Popen([sys.executable, "-W", "ignore", os.path.join(HERE, "early_step.py"), models, day], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env)
        self.ticks, self.open, self.got = pickle.load(self.p.stdout), 0, []

    def ask(self, x):
        self.p.stdin.write((json.dumps(x) + "\n").encode())
        self.p.stdin.flush()
        self.open += 1

        def wait():
            self.got.append(pickle.load(self.p.stdout))
            self.open -= 1

        self.thread = threading.Thread(target=wait)
        self.thread.start()

    def take(self, wait=True):
        if wait and self.open:
            self.thread.join()
        out, self.got = self.got, []
        return out


class Joined:
    def __init__(self, day):
        with open(os.path.join(V2, "line.json")) as f:
            self.line = json.load(f)["folds"][joined.fold(day)]
        none = pd.DataFrame({c: pd.Series(dtype=str if c in ("day", "id") else float) for c in joined.NEED})
        self.day, self.have, self.out = day, {"one": none, "two": none}, []

    def add(self, who, q, late):
        """New rows of one path: their joined chances by what the other has said until then."""
        q = q.assign(day=self.day)[joined.NEED].reset_index(drop=True)
        other = "two" if who == "one" else "one"
        own, theirs = q.score.to_numpy(float), joined.beside(q, self.have[other])
        p = joined.chance(own, theirs, self.line) if who == "one" else joined.chance(theirs, own, self.line)
        self.out.append(q.assign(alone=own, score=p, id=who + " " + q.id, late=late))
        x = pd.concat([self.have[who], q], ignore_index=True) if len(self.have[who]) else q
        self.have[who] = x[x.t > x.t.max() - BACK_S]


def from_loop(said, least):
    """The loop's rows in the frozen version's form."""
    q = said[(said["first"] >= least) & (said.second > 0)]
    q = pd.DataFrame({"t": q.up + W.O.CALC_S, "lat": q._lat, "lon": q._lon, "east": q._east, "north": q._north, "score": q.second, "id": q.storm.astype(str)})
    return at_tornado(q).round({"t": 1, "lat": 4, "lon": 4, "east": 2, "north": 2, "score": 6})


def from_early(q):
    q = q.rename(columns={"blend": "score"}).assign(id=q.id.astype("int64").astype(str), t=q.t.astype(float).round())
    for c, n in ROUND.items():
        q[c] = q[c].astype(float).round(n).astype("float32")
    return q


def main():
    what, conf, net, day, lists, out, *h = sys.argv[1:]
    with open(os.path.join(V2, "open-days.txt")) as f:
        if what != "replay" or day not in f.read().split():
            raise SystemExit("only replays of open days")
    lo, hi = (float(x) for x in h) if h else (0, 24)
    with open(conf) as f:
        model = loop.Model(os.path.dirname(os.path.abspath(conf)), json.load(f))
    b, begun = W.O.begins(day), time.time()
    early, feed, J = Beside(os.path.join(net, "early"), day), feeds.Replay(day, lists), Joined(day)
    L = loop.Loop(feed, model, marks.Book(marks.Folder(out + ".book"), model.version), f"/dev/shm/live-{os.getpid()}")
    warm = b + max(lo * 3600 - 5400, -W.PS_S)
    ps = set(feed.ticks(warm, b + hi * 3600))
    ticks, pace = sorted(ps | {t for t in early.ticks if t < b + hi * 3600}), None
    for now in ticks:
        real = os.environ.get("PACE") and now >= b + lo * 3600
        if real:
            pace = pace or (time.time() - now)
            time.sleep(max(0, now + pace - time.time()))
        late = lambda t: time.time() - pace - t if pace else np.nan
        early.ask(now)
        said = None
        if now in ps:
            for t, up, raw in feed.probsevere(now):
                L.now_.ps[t] = (up, W.probsevere(raw, t, up))
            L.scans(now)
            said = L.file(now)
            L.count["lines"] += 0 if said is None else len(said)
            feed.traffic.used, L.trouble = [], []
        # Path 2's answer first: its rows from this moment are already the other path's last word.
        two = [from_early(q) for x in early.take() for q in x]
        one = [] if said is None else [from_loop(said, model.say_from)]
        have = [q for q in two + one if len(q)]
        for who, new in (("two", two), ("one", one)):  # both are known before either looks at the other
            for q in new:
                if len(q):
                    J.have[who] = pd.concat([J.have[who], q.assign(day=day)[joined.NEED]], ignore_index=True) if len(J.have[who]) else q.assign(day=day)[joined.NEED]
        for who, new in (("two", two), ("one", one)):
            for q in new:
                if len(q):
                    keep = J.have[who]
                    J.add(who, q, late(q.t.max()))
                    J.have[who] = keep[keep.t > now - BACK_S]
    early.ask("end")
    second = early.take()[-1]
    q = pd.concat(J.out, ignore_index=True)
    q[(q.t >= b + lo * 3600) & (q.t < b + hi * 3600)].to_parquet(out)
    print(json.dumps({"path 1": loop.summary(L, time.time() - begun), "path 2": second}, indent=1))


if __name__ == "__main__":
    main()
