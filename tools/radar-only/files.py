"""
Raw radar volumes of any year as one thing: a list of records, unpacked when asked for, each once.

Until about 2016 the archive holds whole files packed as .gz with bare messages inside; later ones are records packed with bzip2, 120 rays each.
The bare messages are cut into the same records, so the decoder of the app and level2.py read both alike. A .gz can only be fetched whole.
Between them the two ways that measure (level2.py's functions, the app's decoder) share what is unpacked.
"""
import datetime as dt
import gzip
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", d) for d in ("tornado-volume", "tornado-look", os.path.join("tornado-look", "v2"))]
import level2 as L  # noqa: E402
import radar  # noqa: E402

UTC = dt.timezone.utc
MESSAGE = 2432


class Volume:
    def __init__(self, raw):
        self.size = len(raw)
        if raw[:2] == b"\x1f\x8b":
            raw = gzip.decompress(raw)
        self.raw, self.head, self.kept = raw, raw[:24], {}
        self.bare = raw[28:30] != b"BZ"
        self.at = bare(raw) if self.bare else L_records(raw)

    def __len__(self):
        return len(self.raw)

    def record(self, i):
        if i not in self.kept:
            self.kept[i] = self.raw[self.at[i][0] : self.at[i][0] + self.at[i][1]] if self.bare else L_unpack(self.raw, self.at[i])
        return self.kept[i]

    def first(self, last=4):
        """The records up to the first with a cut past `last`, as radar.unpack gives them."""
        out = []
        for i in range(len(self.at)):
            r = self.record(i)
            if r:
                out.append(r)
                if len(r) > 51 and r[15] == 31 and r[50] > last:
                    break
        return out


def bare(raw):
    """(begin, length) of runs of messages: what comes before the first ray, then at most 120 rays of one cut."""
    out, pos, start, rays, cut = [], 24, 24, 0, None
    while pos + 28 <= len(raw):
        size, _, kind = struct.unpack(">HBB", raw[pos + 12 : pos + 16])
        n = 12 + size * 2 if kind == 31 else MESSAGE
        now = raw[pos + 50] if kind == 31 and pos + 51 <= len(raw) else None
        if pos + n > len(raw):
            break
        if now is not None and (rays == 0 and pos > start or rays == 120 or (rays and now != cut)):
            out.append((start, pos - start))
            start, rays = pos, 0
        if now is not None:
            cut, rays = now, rays + 1
        pos += n
    if pos > start:
        out.append((start, pos - start))
    return out


# level2.py's functions take the Volume where they took the file's bytes.
L_records, L_unpack = L.records, L._unpack
L.records = lambda v: list(range(len(v.at))) if isinstance(v, Volume) else L_records(v)
L._unpack = lambda v, i: v.record(i) if isinstance(v, Volume) else L_unpack(v, i)


def fetch(key, whole=True, most=5_600_000):
    r = radar.get(f"{radar.L2}/{key}", None if whole or key.endswith(".gz") else {"Range": f"bytes=0-{most - 1}"})
    return None if r is None else Volume(r.content)
