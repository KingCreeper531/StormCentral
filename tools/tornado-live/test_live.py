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
    released()
    pieces()
    quiet()
