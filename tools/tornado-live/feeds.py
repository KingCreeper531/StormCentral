"""
Where the loop gets its files. Two feeds with the same four questions, answered only with what is there at `now`:

  probsevere(now)       new files: [(valid time, upload, bytes)]
  lists(now)            the radars' storm lists known now, as lists.py's table (all of the last hours)
  scans(site, now)      the radar's scans: start → (the four Level III files or None, when the last of them came)
  volume(site, start)   the scan's raw data from its beginning, enough for the two lowest tilts

Replay: an open day from the archives, by the upload times. Live: the same from the live stores. Live refuses to run on a day
before the first day in registration.json: everything from 2026 on is closed until the keeper of the proof says otherwise.
"""
import datetime as dt
import email.utils
import hashlib
import io
import os
import re
import sys
import time

import numpy as np
import pandas as pd
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", "tornado-proof"), os.path.join(HERE, "..", "tornado-look", "v2"), os.path.join(HERE, "..", "tornado-look")]
import radar  # noqa: E402
from compare import nearest  # noqa: E402
from jobs import KDP, VELOCITY  # noqa: E402
from prepare import probsevere_files  # noqa: E402
from probsevere import BUCKET  # noqa: E402

import window as W  # noqa: E402

UTC = dt.timezone.utc
LIST_S = W.chains.LIST_S
IOWA = "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/nexrad_storm_attrs.py?sts={a:%Y-%m-%dT%H:%MZ}&ets={b:%Y-%m-%dT%H:%MZ}&radar=ALL&fmt=csv"
CHUNKS = "https://unidata-nexrad-level2-chunks.s3.amazonaws.com"
KDP_LATE_S = 300
at = lambda t: dt.datetime.fromtimestamp(t, UTC)


class Traffic:
    """What came over the line, by kind; and every source file since the last calculation, for the book."""

    def __init__(self, clock=time.time):
        self.bytes, self.used, self.clock, self.hours = {}, [], clock, {}
        self.asked = {}  # hour → requests for lists of files

    def ask(self, n=1):
        h = int(self.clock() // 3600)
        self.asked[h] = self.asked.get(h, 0) + n

    def add(self, kind, n):
        h = int(self.clock() // 3600)
        self.hours[h] = self.hours.get(h, 0) + n
        self.bytes[kind] = self.bytes.get(kind, 0) + n

    def file(self, kind, name, data, up=None):
        """up: the provider's upload time, where there is one."""
        self.add(kind, len(data))
        self.used.append({"name": name, "size": len(data), "sha256": hashlib.sha256(data).hexdigest(), "up": up, "had": round(self.clock(), 1)})


def four(files, start, now):
    """The scan's two KDP and two velocity files known now, and when the last came. files: which → {time → (key, upload)}."""
    kdp, vel = ([nearest({t: f for t, f in files[c].items() if f[1] <= now}, start) for c in which] for which in (KDP, VELOCITY))
    kdp = [f if f and f[1] - start <= KDP_LATE_S else None for f in kdp]
    if not all(vel):
        return None
    return kdp, vel, max([float(start)] + [f[1] for f in (*kdp, *vel) if f]), all(kdp)


class Replay:
    def __init__(self, day, lists):
        b = W.O.begins(day)
        self.now = b
        self.traffic, self.l2, self.l3 = Traffic(lambda: self.now), {}, {}
        self.real = None  # (radar, minute) → when that list was really there; None: 7.5 minutes for all
        self.files = sorted((up, t, k) for d in (0, 1) for t, up, k in probsevere_files(dt.date.fromisoformat(day) + dt.timedelta(d)) if b - W.PS_S <= t < b + 86400 + 900)
        self.all, self.k = pd.read_parquet(lists), 0

    def ticks(self, begin, end):
        """The moments at which a ProbSevere file came."""
        return [up for up, _, _ in self.files if begin <= up < end]

    def probsevere(self, now):
        out = []
        while self.k < len(self.files) and self.files[self.k][0] <= now:
            up, t, key = self.files[self.k]
            self.k += 1
            if up <= now - W.PS_S:
                continue
            r = radar.get(f"{BUCKET}/{key}")
            if r is not None:
                self.traffic.file("ProbSevere", key, r.content, up)
                out.append((t, up, r.content))
        return out

    def lists(self, now):
        t = self.all.t
        q = self.all[(t + LIST_S <= now) & (t > now - W.LISTS_S)]
        if self.real is None:
            return q
        known = np.array([self.real.get((r, int(x)), x + LIST_S) for r, x in zip(q.NEXRAD, q.t)], float)
        return q[known <= now]  # as live: never before 7.5 minutes, later if it came later

    def _days(self, start):
        return sorted({at(start - 60).date(), at(start + 60).date()})

    def scans(self, site, now):
        self.traffic.ask()  # as many as the live feed would need: one a radar, four for a scan's Level III files
        out = {}
        for d in sorted({at(now - 2700).date(), at(now).date()}):
            if (site, d) not in self.l2:
                self.l2[(site, d)] = radar.volumes("K" + site, d)
            out |= self.l2[(site, d)]
        return sorted(t for t in out if now - 2700 <= t <= now)

    def level3(self, site, start, now):
        self.traffic.ask(4)
        files = {}
        for codes in (*KDP, *VELOCITY):
            got = {}
            for d in self._days(start):
                k = (site, codes, d)
                if k not in self.l3:
                    x = {}
                    for c in codes:
                        x = {**radar.level3_files(site, c, d), **x}
                        if len(x) > 100:
                            break
                    self.l3[k] = x
                got |= self.l3[k]
            files[codes] = got
        return four(files, start, now)

    def volume(self, site, start, most=radar.FIRST):
        key = self.l2[(site, at(start).date())][start]
        r = radar.get(f"{radar.L2}/{key}", {"Range": f"bytes=0-{radar.FIRST - 1}"})
        self.traffic.file("raw radar", key, r.content)
        return key, r.content

    def finished(self, site, start):
        pass


class Live:
    """The live stores. Not tried against today's weather yet: that is closed (see above). test_live.py tries it on made-up stores."""

    def __init__(self, released, clock=time.time, get=radar.get):
        self.clock, self.get, self.released = clock, get, released
        self._allowed()
        self.traffic, self.seen, self.table, self.asked = Traffic(clock), set(), None, 0
        self.off, self.ups, self.parts = None, {}, {}
        self.newest, self.l3, self.looked, self.found = {}, {}, {}, {}

    def _allowed(self):
        if not self.released or self.clock() < dt.datetime.fromisoformat(self.released + "T12:00+00:00").timestamp():
            raise SystemExit("before the registered first day: not released for a live run")

    def _keys(self, bucket, prefix, after=""):
        q = f"{bucket}/?list-type=2&prefix={prefix}" + (f"&start-after={after}" if after else "")
        r = self.get(q)
        text = r.text
        if (d := getattr(r, "headers", {}).get("Date")):  # how far our clock is off, by the store's
            self.off = round(self.clock() - email.utils.parsedate_to_datetime(d).timestamp(), 1)
        self.traffic.ask()
        self.traffic.add("file lists", len(text))
        return [(k, dt.datetime.fromisoformat(m.replace("Z", "+00:00")).timestamp()) for k, m in re.findall(r"<Key>([^<]+)</Key><LastModified>([^<]+)</LastModified>", text)]

    def probsevere(self, now):
        self._allowed()
        out, back = [], 900 if self.seen else W.PS_S  # the first time all that the features look back over
        for d in sorted({at(now - back).date(), at(now).date()}):
            p = f"ProbSevere/{d:%Y%m%d}/"
            for k, up in self._keys(BUCKET, p, f"{p}MRMS_PROBSEVERE_{at(now - back):%Y%m%d_%H%M%S}.json"):
                m = re.search(r"PROBSEVERE_(\d{8}_\d{6})\.json$", k)
                if m and k not in self.seen:
                    r = self.get(f"{BUCKET}/{k}")
                    if r is None:
                        continue
                    self.seen.add(k)
                    self.traffic.file("ProbSevere", k, r.content, up)
                    out.append((dt.datetime.strptime(m[1], "%Y%m%d_%H%M%S").replace(tzinfo=UTC).timestamp(), up, r.content))
        return out

    def lists(self, now):
        """One request every two minutes; the first asks for the last hours, the others for 25 minutes. A list counts from when it was read here."""
        if now - self.asked >= 110:
            back = W.LISTS_S if self.table is None else 1500  # a small server at a university: no more than needed
            r = self.get(IOWA.format(a=at(now - back), b=at(now + 60)))
            self.asked = now
            if r is not None and r.text.startswith("VALID"):
                self.traffic.file("storm lists", "nexrad_storm_attrs", r.content)
                new = W.cells(io.StringIO(r.text))
                old = [] if self.table is None else [self.table[self.table.t < now - back + 60]]
                self.table = pd.concat([*old, new[new.t >= now - back + (60 if old else -60)]], ignore_index=True)
        return self.table[self.table.t > now - W.LISTS_S] if self.table is not None else None

    def _volume(self, site, n):
        """The pieces of one volume that are there, in order without a hole: (start, keys)."""
        got, ups = [], self.ups.setdefault((site, n), {})
        for k, up in self._keys(CHUNKS, f"K{site}/{n}/"):
            m = re.search(r"/(\d{8}-\d{6})-(\d{3})-([SIE])$", k)
            if m:
                ups[k] = up
                got.append((int(dt.datetime.strptime(m[1], "%Y%m%d-%H%M%S").replace(tzinfo=UTC).timestamp()), int(m[2]), k))
        if not got:
            return None
        start = max(g[0] for g in got)
        own = sorted(g for g in got if g[0] == start)
        run = [g[2] for i, g in enumerate(own) if g[1] == i + 1]
        return (start, run) if run else None

    def scans(self, site, now):
        """Follows the radar's volumes by their number (1 to 999, then again from 1), as the app does (src/lib/pro/nexrad/aws.ts)."""
        s = self.newest.get(site)
        if s is None or (now - s[1] > 720 and now - self.looked.get(site, 0) > 60):
            self.looked[site] = now
            text = self.get(f"{CHUNKS}/?list-type=2&delimiter=/&prefix=K{site}/").text
            v = sorted({int(x) for x in re.findall(r"<Prefix>K\w{3}/(\d+)/</Prefix>", text)})
            gap = lambda i: (v[i + 1] if i + 1 < len(v) else v[0] + 999) - v[i]
            for i in sorted(range(len(v)), key=gap, reverse=True)[:4]:
                x = self._volume(site, v[i])
                if x and (s is None or x[0] > s[1]):
                    s = (v[i], x[0])
                    self.found[(site, x[0])] = v[i]
            if s is None:
                return []
            self.newest[site] = s
        for _ in range(6):
            n = s[0] % 999 + 1
            x = self._volume(site, n)
            if not x or x[0] <= s[1]:
                break
            s = self.newest[site] = (n, x[0])
            self.found[(site, x[0])] = n
        self.found = {k: v for k, v in self.found.items() if k[1] > now - 3600}
        return sorted(t for r, t in self.found if r == site and now - 2700 <= t <= now)

    def level3(self, site, start, now):
        files = {}
        for codes in (*KDP, *VELOCITY):
            files[codes] = {}
            for c in codes:  # the newer product, or the older one where that has none for this scan
                p = f"{site}_{c}_{at(start):%Y_%m_%d}"
                files[codes] = {int(dt.datetime.strptime(k[-19:], "%Y_%m_%d_%H_%M_%S").replace(tzinfo=UTC).timestamp()): (k, up) for k, up in self._keys(radar.L3, p, f"{site}_{c}_{at(start - 40):%Y_%m_%d_%H_%M_%S}")}
                if nearest(files[codes], start):
                    break
        return four(files, start, now)

    def volume(self, site, start, most=radar.FIRST):
        """The pieces there are, in order, up to `most` bytes; each is fetched once. The decoder says when it has both tilts."""
        x = self._volume(site, self.found[(site, start)])
        if not x or x[0] != start:
            return None, None
        self.parts = {k: v for k, v in self.parts.items() if k[1] > start - 1800}
        buf, ups, got = b"", self.ups[(site, self.found[(site, start)])], self.parts.setdefault((site, start), {})
        for k in x[1]:
            if k not in got:
                r = self.get(f"{CHUNKS}/{k}")
                if r is None:
                    break
                self.traffic.file("raw radar", k, r.content, ups[k])
                got[k] = r.content
            buf += got[k]
            if len(buf) >= most:
                break
        return f"live/K{site}/{start}", buf

    def finished(self, site, start):
        self.parts.pop((site, start), None)
