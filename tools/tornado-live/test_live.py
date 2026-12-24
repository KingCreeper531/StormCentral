"""
The book of marks, and the live feed on made-up stores: one archived scan of an open day (2025-04-02, KNQA) cut into pieces as the live
store has them, with holes, late pieces and old volumes beside it.  python test_live.py
"""
import datetime as dt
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
        f = f"{d}/book.jsonl"
        b = marks.Book(f)
        for i in range(5):
            b.write({"t": i, "score": i / 10})
        b.done()
        five = b.last
        b = marks.Book(f)  # started again: goes on where it was
        b.write({"t": 5})
        b.done()
        lines, last = marks.read(f)
        assert len(lines) == 6 and last == b.last
        s = marks.FIRST
        for r in lines[:5]:
            s = marks.seal(s, r)
        assert s == five
        whole = open(f).read().splitlines()
        for name, bad in (("changed", [whole[0], whole[1].replace("0.1", "0.9"), *whole[2:]]), ("one left out", whole[:2] + whole[3:]), ("one put in", whole[:2] + whole[1:]), ("two swapped", [whole[1], whole[0], *whole[2:]])):
            open(f, "w").write("\n".join(bad) + "\n")
            try:
                marks.read(f)
            except SystemExit:
                continue
            raise AssertionError(f"not noticed: {name}")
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
    hole = f"KNQA/1/{name(start, 4, 'I')}"
    keep = store.pop(hole)
    _, short = f.volume("NQA", start)
    assert short == b"".join(parts[:3]), "stops at a hole"
    store[hole] = keep
    print("live pieces: fine;", len(parts), "pieces,", round(len(more) / 1e6, 1), "of", round(len(raw) / 1e6, 1), "MB read")


if __name__ == "__main__":
    book()
    released()
    pieces()
