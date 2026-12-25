"""
The live stores tried on real weather, as TRY.md says: only times, sizes, delays, errors by kind and memory come out.

  python try_live.py <config.json> <out.json> [hours, at most 6]
"""
import calendar
import collections
import json
import os
import resource
import shutil
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np

import feeds
import loop
import radar
import scan
import window as W

KEEP = ("ps name to upload", "ps upload to read", "list minute to read", "level3 start to last upload", "scan start to last ray", "scan start to look done", "look later than the tests assume", "calculation", "between calculations")


REASONS = ("no raw data", "no velocity guide", "more", "no velocity", "no tilts", "tilts", "angles")


class Quiet:
    """Takes the place of standard error while it runs: whatever a library prints could name a radar."""

    def write(self, _):
        pass

    def flush(self):
        pass


class Tried(loop.Loop):
    def __init__(self, *a):
        super().__init__(*a)
        self.m, self.errors = collections.defaultdict(list), collections.Counter()
        self.begun = time.time()

    def look(self, site, i, q, want, kdp, vel, up):
        n, broken = len(self.looks), self.count["broken"]
        real, end = scan.decode, []

        def decode(*a):
            r = real(*a)
            end.append(r[2])
            return r

        scan.decode = decode
        try:
            super().look(site, i, q, want, kdp, vel, up)
        finally:
            scan.decode = real
        done = time.time()
        if self.count["broken"] > broken:
            kind, _, text = self.trouble[-1].split(": ", 1)[1].partition(": ")
            self.errors["scan: " + kind + (f", {text}" if text in REASONS else "")] += 1  # the kind alone, and a reason only from the fixed list
        self.trouble.clear()
        if q > self.begun:  # earlier ones were only caught up with
            self.m["level3 start to last upload"].append(up - q)
            if len(self.looks) > n and end and end[-1]:
                self.m["scan start to last ray"].append(end[-1] - q)
                self.m["scan start to look done"].append(done - q)
                self.m["look later than the tests assume"].append(done - (max(up, end[-1] + loop.PIECE_S) + loop.CALC_S))


def spread(v):
    return {"n": len(v), "middle": round(float(np.median(v)), 1), "90%": round(float(np.percentile(v, 90)), 1), "largest": round(float(max(v)), 1)} if v else {"n": 0}


def report(L, feed, out, t0):
    lists, late = np.array(L.m["list minute to read"]), np.array(L.m["look later than the tests assume"])
    r = {
        "hours": round((time.time() - t0) / 3600, 2),
        "seconds": {k: spread(L.m[k]) for k in KEEP},
        "lists later than 7.5 minutes, of 100": round(100 * float((lists > 450).mean()), 1) if len(lists) else None,
        "lists later than so many minutes, of 100": {str(m): round(100 * float((lists > 60 * m).mean()), 1) for m in (6, 7, 7.5, 8, 9, 10, 12, 15, 20)} if len(lists) else None,
        "looks later than the tests assume, of 100": round(100 * float((late > 0).mean()), 1) if len(late) else None,
        "errors": dict(L.errors),
        "scans asked for too early": L.count.get("too early", 0),
        "scans tried": len(L.m["level3 start to last upload"]),
        "MB over the line": {k: round(v / 1e6, 1) for k, v in feed.traffic.bytes.items()},
        "clock off, s": feed.off,
        "peak memory MB": {"loop": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024, "decoder": next((int(l.split()[1]) // 1024 for l in open(f"/proc/{L.model.dec.p.pid}/status") if l.startswith("VmHWM")), None)},
    }
    with open(out + ".part", "w") as f:
        json.dump(r, f, indent=1)
    os.replace(out + ".part", out)


def main():
    conf, out, *h = sys.argv[1:]
    hours, t0 = min(float(h[0]) if h else 6, 6), time.time()
    model = loop.Model(os.path.dirname(os.path.abspath(conf)), json.load(open(conf)))
    folder = f"/dev/shm/try-{os.getpid()}"
    feed = feeds.Live("2020-01-01")  # passes the lock on dates, allowed for this one try (TRY.md)
    L = Tried(feed, model, None, folder)
    sys.stderr = Quiet()
    seen, last, told, rows, asked = set(), None, 0, [], []

    def lists(now):
        before = feed.asked
        q = type(feed).lists(feed, now)
        if feed.asked != before:
            asked.append((before, feed.asked))
        if q is not None:
            for k in set(zip(q.NEXRAD, q.t)) - seen:
                seen.add(k)
                if k[1] > t0:
                    L.m["list minute to read"].append(feed.asked - k[1])
                    # It wasn't there at the request before, so it came somewhere in between: at most so much is our own waiting.
                    rows.append((round(feed.asked - k[1]), round(min(feed.asked - asked[-1][0], feed.asked - k[1])), *k))
        return q

    def write():
        """Each list's delay beside that of the radar's own file with the storm table (NCR) of the same scan. Sorted, without radar or time."""
        need = sorted({(r[2], time.strftime("%Y_%m_%d", time.gmtime(r[3]))) for r in rows})
        with ThreadPoolExecutor(12) as ex:
            got = dict(zip(need, ex.map(lambda k: feed._keys(radar.L3, f"{k[0]}_NCR_{k[1]}_"), need)))
        files = {k: [(calendar.timegm(time.strptime(n[-19:], "%Y_%m_%d_%H_%M_%S")), up) for n, up in v] for k, v in got.items()}
        lines = []
        for read, wait, site, t in rows:
            own = [up - t for s, up in files[(site, time.strftime("%Y_%m_%d", time.gmtime(t)))] if t - 1 <= s < t + 60]
            lines.append((read, wait, round(own[0]) if own else ""))
        with open(out + ".lists.csv", "w") as f:
            f.write("seconds_from_listed_minute_to_read,of_it_at_most_waiting,seconds_from_listed_minute_to_the_radars_own_file\n" + "".join(f"{a},{b},{c}\n" for a, b, c in sorted(lines, key=str)))

    feed.lists = lists
    try:
        try:
            L.catch_up(time.time())
        except Exception as e:
            L.errors["start: " + type(e).__name__] += 1
        while time.time() - t0 < hours * 3600:
            now = time.time()
            try:
                new = feed.probsevere(now)
                if new:
                    now = time.time()
                    for t, up, raw in new:
                        L.m["ps name to upload"].append(up - t)
                        L.m["ps upload to read"].append(now - up)
                        L.now_.ps[t] = (now, W.probsevere(raw, t, now))
                    L.file(now)
                    L.m["calculation"].append(time.time() - now)
                    if last:
                        L.m["between calculations"].append(now - last)
                    last = now
                else:
                    feed.lists(now)
                L.scans(time.time(), time.time() + 45)
            except Exception as e:
                L.errors["loop: " + type(e).__name__] += 1
            feed.traffic.used.clear()
            if time.time() - told > 900:
                told = time.time()
                report(L, feed, out, t0)
                try:
                    write()
                except Exception as e:
                    L.errors["lists: " + type(e).__name__] += 1
            time.sleep(max(5, 20 - (time.time() - now)))
        write()
        report(L, feed, out, t0)
    finally:
        shutil.rmtree(folder, ignore_errors=True)
        L.model.dec.close()


if __name__ == "__main__":
    main()
