"""
A made-up message of a type that nobody knows, in every place of a real scan of an open day (2025-04-02, KNQA): the decoder must make the same input for the network,
all round the radar. And the live store's pieces: one with nothing else in it, one without any record, one with a letter that isn't known; none may stop or delay the scan.

  python test_unknown.py <setup>            the first part needs decode.cjs and the day's list in <setup>/lists or none
"""
import bz2
import datetime as dt
import os
import re
import struct
import sys

import numpy as np

import feeds
import loop
import unknown

radar, scan = loop.radar, loop.scan
UTC = dt.timezone.utc
DAY, SITE = dt.date(2025, 4, 2), "NQA"


def message(kind, body, way):
    size = 16 + len(body)
    day, ms = 20180, 82000000
    head = struct.pack(">HBBHHIHH", 65535, 8, kind, 1, day, ms, size >> 16, size & 65535) if way == "long form" else struct.pack(">HBBHHIHH", size // 2, 8, kind, 1, day, ms, 1, 1)
    m = b"\0" * 12 + head + body
    return m.ljust(2432, b"\0") if way == "frame" else m


def record(r):
    z = bz2.compress(r)
    return struct.pack(">i", len(z)) + z


def main():
    vs = radar.volumes("K" + SITE, DAY)
    start = min(vs, key=lambda t: abs(t - dt.datetime(2025, 4, 2, 23, tzinfo=UTC).timestamp()))
    raw = radar.get(f"{radar.L2}/{vs[start]}").content
    head, records = raw[:24], radar.plain(raw)[0]
    assert all(unknown.without(r) is r for r in records), "a record as it is today stays untouched"
    files = {}
    for codes in (*feeds.KDP, *feeds.VELOCITY):
        files[codes] = next(x for c in codes if (x := radar.level3_files(SITE, c, DAY)))
    kdp, vel, _, _ = feeds.four(files, start, start + 3600)
    kdp, vel = ([radar.get(f"{radar.L3}/{f[0]}").content if f else None for f in q] for q in (kdp, vel))
    dec = radar.Decoder(os.path.join(sys.argv[1], "decode.cjs"))
    cells = [(30.0 + 60 * i, 70000) for i in range(6)]  # all round
    decode = lambda rs: scan.decode(dec, "live/none", head + b"".join(map(record, rs)), kdp, cells, vel)
    info, want, end = decode(records)
    assert info["ok"]
    noise, n = np.random.default_rng(1), 0
    for kind in (30, 20, 34, 200):  # 30: said to be Build 25's, in a record of its own after the volume
        for way, size in (("frame", 2000), ("short form", 1000), ("short form", 40000), ("short form", 131000), ("long form", 1300000)):
            m = message(kind, noise.integers(0, 256, size, dtype=np.uint8).tobytes(), way)
            r = records
            for where, rs in (("alone, first", [m, *r]), ("alone, between", [*r[:3], m, *r[3:]]), ("alone, last", [*r, m]), ("before rays", [*r[:4], m + r[4], *r[5:]]), ("behind rays", [*r[:4], r[4] + m, *r[5:]]), ("before the scan pattern", [m + r[0], *r[1:]]), ("twice", [*r[:4], m + m + r[4], *r[5:]])):
                i, data, e = decode(rs)
                assert i["ok"] and np.array_equal(data, want, equal_nan=True) and e == end, (kind, way, size, where)
                n += 1
    dec.close()
    print("unknown messages:", n, "places, the network's input is the same each time")

    new = record(message(30, noise.integers(0, 256, 40000, dtype=np.uint8).tobytes(), "short form"))
    parts = [(head if not i else b"") + record(r) for i, r in enumerate(records)]
    name = lambda i, k: f"K{SITE}/7/{dt.datetime.fromtimestamp(start, UTC):%Y%m%d-%H%M%S}-{i + 1:03d}-{k}"
    for what, piece, letter in (("only the new message", new, "I"), ("no record in it", b"something else" * 40, "I"), ("another letter", new, "X"), ("empty", b"", "I")):
        for at in (1, 3, 9, len(parts) - 1, len(parts)):  # the last: behind the scan's own end
            some = [*parts[:at], piece, *parts[at:]]
            store = {name(i, letter if i == at else "S" if not i else "E" if i == len(some) - 1 or p is parts[-1] else "I"): p for i, p in enumerate(some)}

            class Reply:
                def __init__(self, content):
                    self.content, self.text = content, content.decode("latin1") if len(content) < 10**6 else ""

            def get(url, headers=None):
                if "list-type=2" not in url:
                    return Reply(store[url.split(".com/")[1]])
                p = re.search(r"prefix=([^&]*)", url)[1]
                if "delimiter" in url:
                    return Reply(f"<Prefix>K{SITE}/7/</Prefix>".encode())
                return Reply("".join(f"<Key>{k}</Key><LastModified>{dt.datetime.fromtimestamp(start + 60, UTC):%Y-%m-%dT%H:%M:%S.000Z}</LastModified>" for k in sorted(store) if k.startswith(p)).encode())

            f = feeds.Live("2020-01-01", clock=lambda: start + 400, get=get)
            assert f.scans(SITE, start + 400) == [start]
            _, buf = f.volume(SITE, start, 10**9)
            got = radar.unpack(buf)[0]
            assert [r for r in got if r] == records, (what, at)
    print("live pieces with something unknown in them: passed over, every known record is there")


if __name__ == "__main__":
    main()
