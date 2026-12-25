"""
The book of marks, and the live feed on made-up stores: one archived scan of an open day (2025-04-02, KNQA) cut into pieces as the live
store has them, with holes, late pieces and old volumes beside it.  python test_live.py
"""
import datetime as dt
import gzip
import io
import json
import os
import re
import struct
import tempfile

import feeds
import made
import marks
import radar

UTC = dt.timezone.utc


def book():
    with tempfile.TemporaryDirectory() as d:
        s = marks.Folder(d)
        b = marks.Book(s, "v" * 64)
        for i in range(5):
            b.write(1e9 + 120 * i, {"storms": [i]})
        five = b.last
        b = marks.Book(s, "v" * 64)  # started again: goes on where it was
        b.write(1e9 + 600, {"storms": []})
        q, last = marks.read(s)
        assert [x["n"] for x in q] == [1, 2, 3, 4, 5, 6] and last == b.last and q[5]["before"] == five
        try:
            b.write(1e9 + 600, {"storms": ["another"]})
            raise AssertionError("wrote over a file")
        except FileExistsError:
            pass
        names = [n for n, _ in s.all()]
        whole = {n: open(n, "rb").read() for n in names}
        other = json.loads(gzip.decompress(whole[names[1]])) | {"storms": [9]}
        for what, change in (("changed", {names[1]: gzip.compress(json.dumps(other).encode())}), ("left out", {names[2]: None}), ("two swapped", {names[1]: whole[names[2]], names[2]: gzip.compress(json.dumps(other | {"n": 3}).encode())})):
            for n, raw in (whole | change).items():
                if raw is None:
                    os.remove(n)
                else:
                    open(n, "wb").write(raw)
            try:
                marks.read(s)
            except SystemExit:
                continue
            raise AssertionError(f"not noticed: {what}")
    print("book: fine")


def said():
    """The marks written on the go are the judge's, also when the run is killed and started again in between, with or without its last state."""
    import numpy as np
    import pandas as pd

    rng, J, levels, begin = np.random.default_rng(3), made.J, {"strong": 0.25, "weaker": 0.189}, J_begin()
    n, count = 60, 0
    lat, lon, east, north = 35 + rng.uniform(-1, 1, n), -90 + rng.uniform(-1, 1, n), rng.uniform(5, 25, n), rng.uniform(0, 20, n)
    rounds, z = [], rng.uniform(-4, -1, n)
    for i in range(400):
        t, z = begin + 120 * i, z + rng.normal(0, 0.4, n) - 0.05 * (z + 2)
        rounds.append((t, [{"id": k + 1, "lat": round(lat[k] + north[k] * 120 * (i % 60) / 111200, 4), "lon": round(lon[k] + east[k] * 120 * (i % 60) / 91000, 4), "east": round(east[k], 2), "north": round(north[k], 2), "second": round(1 / (1 + np.exp(-z[k])), 5), "scan_end": None} for k in range(n) if rng.random() < 0.9]))
    rows = J.at_tornado(pd.DataFrame([q | {"t": t, "score": q["second"]} for t, r in rounds for q in r]))
    table = J.table(rows)
    for kill in (None, "with the state", "without it"):
        with tempfile.TemporaryDirectory() as d:
            m = made.Said(d, "v" * 64, levels)
            for i, (t, r) in enumerate(rounds):
                if kill and i % 37 == 36:
                    old, m = m, made.Said(d, "v" * 64, levels)
                    m.again(t, old.covered if kill == "with the state" else None)
                m.add(t, r, i)
            got = [json.loads(line) for f in sorted(os.listdir(m.folder)) for line in open(os.path.join(m.folder, f))]
            for level, least in levels.items():
                want = {(table[0][i], int(table[6][i])) for i in J.marks(table, least)}
                have = [(q["made"], q["storm"]) for q in got if q["level"] == level]
                assert len(have) == len(set(have))
                if kill != "without it":
                    assert set(have) == want, (kill, level, len(have), len(want))
                count += len(have)
                for i, a in enumerate(have):  # in no case one storm twice within 30 minutes
                    assert not any(b[1] == a[1] and 0 < b[0] - a[0] <= J.HOLDS for b in have[i + 1 :]), (kill, level)
            q = made.close(d, "v" * 64, made.day_of(begin), (3, "x"))
            assert q["marks_sha256"] == marks.sha(open(m.path(made.day_of(begin)), "rb").read())
    print("marks when made: fine;", count)


def J_begin():
    return dt.datetime(2025, 4, 2, 12, tzinfo=UTC).timestamp()


def linked():
    """Cells linked bit by bit, with only the last four hours kept, belong to the same storms as when the whole day is linked at once."""
    import numpy as np
    import pandas as pd

    import loop

    V, rng, rows = loop.W.chains.storms, np.random.default_rng(5), []
    whole = V.link
    for s in range(400):
        t0, la, lo, u, v = rng.uniform(0, 36000), rng.uniform(34, 37), rng.uniform(-92, -88), rng.uniform(0, 0.02), rng.uniform(0, 0.02)
        for i in range(rng.integers(1, 25)):
            d = 300 * i
            x = {"t": int((t0 + d) // 60 * 60), "radar": "AB"[s % 2], "AZIMUTH": float(s), "RANGE": 50.0, "lat": la + v * d / 111.2 + rng.normal(0, 0.02), "lon": lo + u * d / 90 + rng.normal(0, 0.02), "u": u, "v": v}
            rows += [x] * (1 + (rng.random() < 0.02))
    e = pd.DataFrame(rows).sort_values(["t", "radar"], kind="stable").reset_index(drop=True)
    e["row"] = range(len(e))
    want = whole(e.copy()).set_index("row").storm
    S, n = loop.Storms(), 0
    S.today("a")
    for now in range(0, 50000, 480):
        q = e[(e.t <= now) & (e.t > now - 4 * 3600)].reset_index(drop=True)
        if len(q):
            got = S.link(q).set_index("row").storm
            assert (got == want[got.index]).all(), now
            n = max(n, got.max())
    V.link = whole
    print("storms linked bit by bit: fine;", n + 1, "storms,", len(e), "cells")


class Reply:
    def __init__(self, content):
        self.content, self.text = content, content.decode("latin1") if len(content) < 10**6 else ""


def released():
    t = dt.datetime(2026, 5, 1, tzinfo=UTC).timestamp()
    for day, ok in ((None, False), ("2026-06-01", False), ("2026-04-01", True)):
        try:
            feeds.Live(day, clock=lambda: t, get=None)
            assert ok, day
        except SystemExit:
            assert not ok, day
    print("released days only: fine")


def pieces():
    day = dt.date(2025, 4, 2)
    vs = radar.volumes("KNQA", day)
    start = min(vs, key=lambda t: abs(t - dt.datetime(2025, 4, 2, 23, tzinfo=UTC).timestamp()))
    raw = radar.get(f"{radar.L2}/{vs[start]}").content
    cuts, at = [], 24  # one piece per bzip2 record, the first with the header, as the live store has them
    while at + 4 <= len(raw) and (n := abs(struct.unpack(">i", raw[at : at + 4])[0])):
        cuts.append((at, at + 4 + n))
        at += 4 + n
    parts = [raw[0 if i == 0 else a : b] for i, (a, b) in enumerate(cuts)]
    name = lambda t, i, k: f"{dt.datetime.fromtimestamp(t, UTC):%Y%m%d-%H%M%S}-{i:03d}-{k}"
    store = {}
    kind = lambda i: "S" if i == 0 else "E" if i == len(parts) - 1 else "I"
    for i, p in enumerate(parts):
        store[f"KNQA/999/{name(start - 400, i + 1, kind(i))}"] = (start - 390 + 4 * i, p)
        store[f"KNQA/1/{name(start, i + 1, kind(i))}"] = (start + 10 + 4 * i, p)
    for n, ago in ((997, 1200), (998, 800), (2, 86400), (3, 86000), (400, 200000)):  # older ones, and strays of an earlier round
        store[f"KNQA/{n}/{name(start - ago, 1, 'S')}"] = (start - ago + 10, parts[0])
    clock = [start]

    def get(url, headers=None):
        there = {k: v for k, v in store.items() if v[0] <= clock[0]}
        if "list-type=2" not in url:
            return Reply(there[url.split(".com/")[1]][1])
        prefix = re.search(r"prefix=([^&]*)", url)[1]
        ks = sorted(k for k in there if k.startswith(prefix))
        if "delimiter" in url:
            return Reply("".join(f"<Prefix>{p}/</Prefix>" for p in sorted({"/".join(k.split("/")[:2]) for k in ks})).encode())
        stamp = lambda t: dt.datetime.fromtimestamp(t, UTC).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        return Reply("".join(f"<Key>{k}</Key><LastModified>{stamp(there[k][0])}</LastModified>" for k in ks).encode())

    f = feeds.Live("2020-01-01", clock=lambda: clock[0], get=get)
    clock[0] = start - 5
    assert f.scans("NQA", clock[0]) == [start - 400], "the scan before, from 999"
    clock[0] = start + 100
    assert f.scans("NQA", clock[0]) == [start - 400, start], "over from 999 to 1"
    _, some = f.volume("NQA", start)
    assert raw.startswith(some) and len(some) < len(raw), "the pieces so far are the file's beginning"
    clock[0] = start + 2000
    f.scans("NQA", start + 400)
    _, more = f.volume("NQA", start)
    assert raw.startswith(more) and len(more) >= min(radar.FIRST, len(raw))
    asked = len(f.traffic.used)
    _, all_ = f.volume("NQA", start, 10**9)
    assert all_ == raw[: len(all_)] and len(all_) > len(more), "asked for more: the rest too"
    again = len(f.traffic.used)
    f.volume("NQA", start, 10**9)
    assert len(f.traffic.used) == again > asked, "no piece is fetched twice"
    hole = f"KNQA/1/{name(start, 4, 'I')}"
    keep = store.pop(hole)
    _, short = f.volume("NQA", start)
    assert short == b"".join(parts[:3]), "stops at a hole"
    store[hole] = keep
    assert all(u["sha256"] and u["up"] for u in f.traffic.used), "every piece with its checksum and upload time"
    print("live pieces: fine;", len(parts), "pieces,", round(len(more) / 1e6, 1), "of", round(len(raw) / 1e6, 1), "MB read")


def quiet():
    """Hours without a rotating storm, or without any: no rows, and no error."""
    import pandas as pd

    import window as W

    csv = "VALID,NEXRAD,AZIMUTH,RANGE,TVS,MESO,POSH,MAX_DBZ,TOP,VIL,DRCT,SKNT,LAT,LON\n"
    t = dt.datetime(2025, 4, 2, 20, tzinfo=UTC).timestamp()
    with tempfile.TemporaryDirectory() as d:
        n = W.Now(d)
        n.ps[t] = (t + 120, W.EMPTY.empty_table())
        n.lists = W.cells(io.StringIO(csv + "202504021950,NQA,200,60,NONE,1,0,50,30,20,240,30,35.0,-90.0\n"))
        assert n.rows(t + 120) is None
        n.lists = n.lists[:0]
        assert n.rows(t + 120) is None
        n.lists = pd.concat([W.cells(io.StringIO(csv + "202504021950,NQA,200,60,TVS,7,0,50,30,20,240,30,35.0,-90.0\n"))])
        assert n.rows(t + 120) is None  # a storm, but no ProbSevere outline anywhere
    print("quiet hours: fine")


if __name__ == "__main__":
    book()
    said()
    linked()
    released()
    pieces()
    quiet()
