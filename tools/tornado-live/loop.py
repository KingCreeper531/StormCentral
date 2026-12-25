"""
Path 1 as it would run by itself, one process: every two minutes a new ProbSevere file, the storms as they stand, the network's look at
the scans of the storms worth one, the second step, and a file with every storm's chances.

  python loop.py replay <config.json> <day> <lists/day.parquet> <folder> [<from hour after 12 UTC> <to>]
  python loop.py live   <config.json> <folder>     only the version in registration.json, and only from its first day on
  python loop.py version <config.json>             the version's SHA-256, for registration.json

The model's files are named in config.json and checked against their SHA-256 there before anything runs.
"""
import hashlib
import json
import os
import pickle
import resource
import sys
import time

import numpy as np

import feeds
import marks
import window as W

import netjoin  # noqa: E402  (window.py sets the path)
import radar
import scan
import stack
import train as T
from network import coordinates, scale
from truth import km
from turn import turning

# A scan is looked at when its Level III files are there, at most so long after its start.
WAIT_S, KDP_S = 900, 300
PIECE_S, CALC_S = netjoin.PIECE_S, netjoin.CALC_S


class Line:
    """The second step from its numbers (train.py's Line)."""

    def __init__(self, d):
        self.names = d["names"]
        self.mid, self.m, self.s, self.w = (np.asarray(d[k], float) for k in ("mid", "mean", "sd", "weights"))
        self.b = float(d["constant"])

    def __call__(self, x):
        x = T.Line.squeeze(x)
        x = np.where(np.isnan(x), self.mid, x)
        return 1 / (1 + np.exp(-(np.clip((x - self.m) / self.s, -5, 5) @ self.w + self.b)))


def version(folder, conf):
    """One SHA-256 for the code, the learned files, the settings and the packages."""
    import importlib.metadata as im

    here = os.path.dirname(os.path.abspath(__file__))
    parts = {k: v for k, v in conf.items() if k != "registration"}
    for d in (".", "../tornado-look", "../tornado-look/v2", "../tornado-proof", "../tornado-early"):
        for f in sorted(os.listdir(os.path.join(here, d))):
            if f.endswith((".py", ".json")):
                parts[f"{d}/{f}"] = marks.sha(open(os.path.join(here, d, f), "rb").read())
    parts |= {p: im.version(p) for p in ("numpy", "pandas", "pyarrow", "lightgbm", "onnxruntime", "shapely", "orjson")}
    return marks.sha(json.dumps(parts, sort_keys=True).encode())


class Trees:
    """The second step as small trees, their inputs in the order of stack.USE."""

    def __init__(self, path, way):
        import lightgbm as lgb

        self.names, self.m = stack.USE[way], lgb.Booster(model_file=path)

    def __call__(self, x):
        return self.m.predict(x, num_threads=1)


class Model:
    def __init__(self, folder, conf):
        import lightgbm as lgb
        import onnxruntime as ort

        for f, want in conf["files"].items():
            if hashlib.sha256(open(os.path.join(folder, f), "rb").read()).hexdigest() != want:
                raise SystemExit(f"{f} isn't the frozen file")
        p = lambda k: os.path.join(folder, conf[k])
        self.trees = lgb.Booster(model_file=p("first"))
        # "net-line": a line on the first chance, ProbTor and the network. "2net-turn": trees, network and measured rotation at both places.
        self.way = conf.get("way", "net-line")
        self.line = Line(json.load(open(p("second")))) if self.way == "net-line" else Trees(p("second"), self.way)
        # Holds the decoder's memory down (path 1's measurement: the same results, a little slower).
        os.environ.setdefault("NODE_OPTIONS", "--max-old-space-size=128 --max-semi-space-size=2")
        o = ort.SessionOptions()
        o.intra_op_num_threads = o.inter_op_num_threads = 1
        o.enable_cpu_mem_arena = False  # hands memory back between scans; the results are the same
        self.net = ort.InferenceSession(p("network"), o, providers=["CPUExecutionProvider"])
        self.dec = radar.Decoder(p("decoder"))
        self.look_from, self.say_from = conf["look_from"], conf["say_from"]
        self.version = version(folder, conf)

    def first(self, q):
        names = self.trees.feature_name()
        return self.trees.predict(q[names].to_numpy(np.float32), num_threads=1)


class Storms:
    """Gives a storm the same number from file to file, though the window links them anew each time."""

    def __init__(self, first=0):
        self.cell, self.n = {}, first
        real = W.chains.storms.link

        def link(e):
            self.linked = real(e)
            return self.linked

        W.chains.storms.link = link

    def names(self, tracks, now):
        out, taken = {}, set()
        for s, g in self.linked[self.linked.storm.isin(set(tracks))].groupby("storm"):
            keys = list(zip(g.t, g.radar, g.AZIMUTH, g.RANGE, g.lat))
            known = next((self.cell[k] for k in reversed(keys) if k in self.cell and self.cell[k] not in taken), None)
            if known is None:
                self.n += 1
                known = self.n
            taken.add(known)
            for k in keys:
                self.cell[k] = known
            out[s] = known
        self.cell = {k: v for k, v in self.cell.items() if k[0] > now - W.LISTS_S}
        return np.array([out[t] for t in tracks])


class Loop:
    def __init__(self, feed, model, book, folder, first=0):
        """first: numbers of storms count from here, so that a second start never uses one again."""
        self.feed, self.model, self.book, self.folder = feed, model, book, folder
        self.size = []
        self.kept = [*netjoin.NAMES] if model.way == "net-line" else [*netjoin.NAMES, *netjoin.TURN, *("2" + k for k in (*netjoin.NAMES, *netjoin.TURN))]
        self.now_, self.storms = W.Now(folder), Storms(first)
        self.since = {}  # storm → when it was first worth a look
        self.on, self.was, self.looks, self.done, self.waits = {}, {}, [], set(), []
        self.count = {"files": 0, "scans": 0, "looks": 0, "lines": 0, "broken": 0}
        self.spent, self.trouble = {}, []

    def took(self, what, since):
        self.spent.setdefault(what, []).append(time.time() - since)

    def scans(self, now, until=None):
        """Looks at every scan whose files are there by now, for storms that were worth a look by then. until: live, the next file waits then."""
        there, jobs = {}, {}
        for s, w in self.on.items():
            w = np.array(w)
            if w[-1] < now - WAIT_S - scan.AFTER_S:
                continue
            # As scan.py does it: every 5 minutes, counted from when the storm was first worth a look, the nearest working radar at its place
            # then; a scan is for this storm if it was worth a look from 4 minutes before the scan's start until its two lowest tilts were done.
            begin = self.since[s] - scan.SCAN_S
            for start in begin + 300 * np.arange(max(0, (now - WAIT_S - begin) // 300), max(0, (now - begin) // 300) + 1):
                y, x, _ = scan.known(self.was[s], start)
                d = km(scan.SLAT, scan.SLON, y, x)
                for i in np.argsort(d)[:3]:
                    if d[i] > scan.MOST_KM:
                        break
                    site = scan.SITES[i]
                    if site not in there:
                        there[site] = np.array(self.feed.scans(site, now), float)
                    t = there[site]
                    if not len(t) or np.abs(t - start).min() > 1200:
                        continue  # not working then: the next nearest
                    for q in t[(t >= start) & (t < start + 300)]:
                        if ((w >= q - scan.AFTER_S) & (w <= q + scan.SCAN_S)).any():
                            jobs.setdefault((int(q), site, i), []).append(s)
                    break
        for (q, site, i), want in sorted(jobs.items()):
            if (site, q) in self.done or now < q + scan.SCAN_S:
                continue
            if now > q + WAIT_S:
                self.done.add((site, q))
                continue
            f = self.feed.level3(site, q, now)
            if f is None or not (f[3] or now >= q + KDP_S):
                continue
            if until and time.time() > until:
                return
            self.done.add((site, q))
            self.look(site, i, q, want, *f[:3])
        self.done = {k for k in self.done if k[1] > now - 7200}

    def look(self, site, i, q, want, kdp, vel, up):
        cells = []
        for s in want:
            y, x, r = scan.known(self.was[s], q)
            az, far = scan.bearing(scan.SLAT[i], scan.SLON[i], y, x)
            if not any(np.hypot(c[2] / 1000 - far, np.radians((c[1] - az + 180) % 360 - 180) * far) < 8 for c in cells):
                cells.append([s, round(float(az), 1), int(round(float(far) * 1000)), round(r / 2 + 5, 1)])
        a = time.time()
        try:
            key, buf = self.feed.volume(site, q)
            if not buf:
                raise ValueError("no raw data")
            l3 = [[None if f is None else radar.get(f"{radar.L3}/{f[0]}").content for f in fs] for fs in (kdp, vel)]
            for f, b in zip((*kdp, *vel), (*l3[0], *l3[1])):
                if f:
                    self.feed.traffic.file("Level III", f[0], b, f[1])
            self.took("fetch a scan", a)
            a = time.time()
            for most in (radar.FIRST, 2 * radar.FIRST, 4 * radar.FIRST):
                info, data, end = scan.decode(self.model.dec, key, buf, l3[0], [(c[1], c[2]) for c in cells], l3[1])
                if info["ok"] or info.get("why") != "more" or isinstance(self.feed, feeds.Replay) or len(buf) < most:
                    break  # a replay has already asked the archive for more by itself
                key, buf = self.feed.volume(site, q, 2 * most)
            if data is None or not all(info.get("guided") or [0]):
                raise ValueError(info.get("why") or "no velocity guide")
            self.count["scans"] += 1
            for k in range(0, len(cells), 8):
                c = cells[k : k + 8]
                logit, maps = self.model.net.run(["logit", "heatmap"], {"x": scale(data[k : k + 8]), "coordinates": np.stack([coordinates(b[2] - 30000) for b in c])})
                for b, z, m, x in zip(c, logit[:, 0], maps[:, 0], data[k : k + 8]):
                    # As the batch keeps it: in half precision, and with the time it would have been ready.
                    ready = max(up, end + PIECE_S) + CALC_S if isinstance(self.feed, feeds.Replay) else time.time()
                    self.looks.append((ready, q, site, b[1], b[2] / 1000, round(float(z), 3), np.asarray(m, "<f2"), None, np.asarray(turning(x, b[2]), "<f2").reshape(7, 8, 15) if self.model.way != "net-line" else None))
                    self.count["looks"] += 1
            self.feed.finished(site, q)
            self.took("network a scan", a)
        except Exception as e:  # one broken scan mustn't stop the rest
            if str(e) == "more" and not isinstance(self.feed, feeds.Replay):  # live, the last pieces of the two tilts aren't there yet: again next time
                self.done.discard((site, q))
                self.count["too early"] = self.count.get("too early", 0) + 1
                return
            self.feed.finished(site, q)
            self.count["broken"] += 1
            self.trouble.append(f"K{site} {q}: {type(e).__name__}: {e}"[:200])
            print("scan", site, q, f"{type(e).__name__}: {e}"[:150], file=sys.stderr, flush=True)
            if self.model.dec.p.poll() is not None:
                self.model.dec = radar.Decoder(self.model.dec.p.args[1])

    def file(self, now):
        """A ProbSevere file has come: every storm's chance, by what is known now."""
        a = time.time()
        self.now_.lists = self.feed.lists(now)
        self.now_.forget(now)
        q = self.now_.rows(now)
        self.took("storms a file", a)
        self.count["files"] += 1
        self.looks = [x for x in self.looks if x[1] > now - 3000]
        if q is None:
            return None
        a = time.time()
        ids = self.storms.names(q._track.to_numpy(), now)
        p = self.model.first(q)
        up = q._up.to_numpy()
        for s, r, c in zip(ids, q.itertuples(), p):
            h = self.was.setdefault(s, {k: np.zeros(0) for k in ("up", "lat", "lon", "east", "north", "long")})
            new = {"up": now, "lat": q._lat[r.Index], "lon": q._lon[r.Index], "east": q._east[r.Index], "north": q._north[r.Index], "long": np.nan_to_num(q.long[r.Index], nan=10.0)}
            self.was[s] = {k: np.append(h[k][-60:], v) for k, v in new.items()}
            if c >= self.model.look_from:
                self.on.setdefault(s, []).append(now)
                self.since.setdefault(s, now)
        self.on = {s: w[-60:] for s, w in self.on.items() if w[-1] > now - 3600}
        self.was = {s: h for s, h in self.was.items() if h["up"][-1] > now - 3600}
        self.since = {s: t for s, t in self.since.items() if s in self.was}
        # The second step by the batch's own functions, which read a day's files.
        f = self.folder
        for d in ("table", "first", "nets", "nets2"):
            os.makedirs(f"{f}/{d}", exist_ok=True)
        t = W.pa.Table.from_pandas(q, preserve_index=False).replace_schema_metadata({b"hits": pickle.dumps({}), b"there": b"1"})
        W.pq.write_table(t, f"{f}/table/now.parquet", compression="none")
        np.save(f"{f}/first/all-now.npy", p.astype(np.float32))
        day, begins = "now", T.O.begins
        T.O.begins = lambda d: 0 if d == day else begins(d)
        try:
            os.environ.pop("READ", None)
            netjoin.one((day, self.looks, f"{f}/table", f"{f}/nets"))
            stack.NETS2 = None
            if self.model.way[0] == "2":
                os.environ["READ"], stack.NETS2 = "tornado", f"{f}/nets2"
                netjoin.one((day, self.looks, f"{f}/table", f"{f}/nets2"))
            x, _, _ = stack.rows(f"{f}/table", f"{f}/first", f"{f}/nets", day)
        finally:
            T.O.begins = begins
        z = self.model.line(np.stack([x[n] for n in self.model.line.names], 1).astype(np.float32))
        z = np.where(p >= self.model.say_from, z, 0)
        self.took("models a file", a)
        said = q[["_lat", "_lon", "_east", "_north", "_ptor10"]].assign(storm=ids, first=p, second=z, net=x["n_here"], up=up, **{k: x[k] for k in self.kept})
        return said

    def catch_up(self, now):
        """After a start in the middle of the day: the last two hours' files once more, in order and without a word in the book. That brings
        back the storms, their history and which of them were worth a look; then the scans of the last 15 minutes are looked at."""
        files = sorted(((up, t, raw) for t, up, raw in self.feed.probsevere(now)), key=lambda f: f[:2])
        for up, t, raw in files:
            self.now_.ps[t] = (up, W.probsevere(raw, t, up))
            if up > now - 3000:  # earlier ones are only history
                self.file(up)
        self.scans(now)

    def say(self, said, now, begun, ended):
        """One file for this calculation, also without a storm: every storm from the first chance that counts on, at the list's place; the judge
        moves them. The marks of any level follow from these."""
        storms = []
        for r in () if said is None else said[said["first"] >= self.model.say_from].to_dict("records"):
            n = {k: round(float(r[k]), 4) for k in self.kept if np.isfinite(r[k])}
            storms.append({"id": int(r["storm"]), "lat": round(float(r["_lat"]), 4), "lon": round(float(r["_lon"]), 4), "east": round(float(r["_east"]), 2), "north": round(float(r["_north"]), 2), "first": round(float(r["first"]), 5), "probtor": round(float(r["_ptor10"]), 1), "network": n, "second": round(float(r["second"]), 5)})
        t = self.feed.traffic
        self.size.append(self.book.write(begun, {"ended": round(ended, 1), "clock_off": getattr(self.feed, "off", None), "file": now, "storms": storms, "sources": t.used, "trouble": self.trouble}))
        self.count["lines"] += len(storms)
        t.used, self.trouble = [], []


def summary(L, seconds):
    ms = lambda v: f"{np.mean(v):.2f} s, at most {max(v):.2f}"
    me, kid = (resource.getrusage(w).ru_maxrss // 1024 for w in (resource.RUSAGE_SELF, resource.RUSAGE_CHILDREN))
    node = [int(l.split()[1]) // 1024 for l in open(f"/proc/{L.model.dec.p.pid}/status") if l.startswith("VmHWM")] or [kid]
    return {"counts": L.count, "MB over the line": {k: round(v / 1e6, 1) for k, v in L.feed.traffic.bytes.items()}, "time": {k: ms(v) for k, v in L.spent.items()}, "peak memory MB": {"loop": me, "decoder": node[0]}, "KB a calculation": f"{np.mean(L.size) / 1e3:.1f}, at most {max(L.size) / 1e3:.1f}" if L.size else None, "seconds": round(seconds)}


def main():
    what, conf, *a = sys.argv[1:]
    c = json.load(open(conf))
    if what == "version":
        print(version(os.path.dirname(os.path.abspath(conf)), c))
        return
    model = Model(os.path.dirname(os.path.abspath(conf)), c)
    if what == "replay":
        import pandas as pd

        day, lists, path, *h = a
        lo, hi = (float(x) for x in h) if h else (0, 24)
        b = W.O.begins(day)
        feed = feeds.Replay(day, lists)
        L = Loop(feed, model, marks.Book(marks.Folder(path), model.version), f"/dev/shm/live-{os.getpid()}")
        t0, out = time.time(), []
        warm = max(lo * 3600 - 5400, -W.PS_S)
        if os.environ.get("COLD"):  # as if started again at that hour
            warm = lo * 3600
            L.catch_up(b + warm - 1)
            print("caught up in", round(time.time() - t0), "s", flush=True)
        pace = None
        for now in feed.ticks(b + warm, b + hi * 3600):
            if os.environ.get("PACE") and now >= b + lo * 3600:  # at real speed, once warmed up
                pace = pace or (time.time() - now)
                time.sleep(max(0, now + pace - time.time()))
            a = time.time()
            for t, up, raw in feed.probsevere(now):
                L.now_.ps[t] = (up, W.probsevere(raw, t, up))
            L.scans(now)
            said = L.file(now)
            if now >= b + lo * 3600:
                L.say(said, now, now, now + W.O.CALC_S)
                if said is not None:
                    out.append(said)
            L.took("everything a file", a)
        if out:
            pd.concat(out, ignore_index=True).to_parquet(path.rstrip("/") + ".rows.parquet")
        print(json.dumps(summary(L, time.time() - t0), indent=1))
        return
    path, = a
    reg = json.load(open(os.path.join(os.path.dirname(os.path.abspath(conf)), c["registration"])))
    if reg["version"] != model.version:
        raise SystemExit("this isn't the registered version")
    feed = feeds.Live(reg["first day"])
    L = Loop(feed, model, marks.Book(marks.Folder(path), model.version), f"/dev/shm/live-{os.getpid()}", int(time.time()))
    L.trouble.append("started")
    L.catch_up(time.time())
    spoke = 0
    while time.time() < W.O.begins(reg["last day"]) + 86400:
        now, said, new = time.time(), None, []
        try:
            new = feed.probsevere(now)
            if new:
                now = time.time()  # a file counts from when it was read here, so do the looks that were ready by then
                for t, _, raw in new:
                    L.now_.ps[t] = (now, W.probsevere(raw, t, now))
                said = L.file(now)
        except Exception as e:
            L.trouble.append(f"{type(e).__name__}: {e}"[:200])
        if new or L.trouble or now - spoke > 120:  # also without a new file: the gap has to show
            L.say(said, now, now, time.time())
            spoke = now
        try:
            L.scans(time.time(), time.time() + 45)
        except Exception as e:
            L.trouble.append(f"{type(e).__name__}: {e}"[:200])
        time.sleep(max(5, 20 - (time.time() - now)))


if __name__ == "__main__":
    main()
