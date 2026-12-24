"""The files in public/places/, one for each square degree. src/lib/places/format.ts says how one looks."""
import collections
import gzip
import math
import struct
import sys
import zlib

from .names import clean

# As in src/lib/places/format.ts.
VERSION = 2
CELLS = 200
STEPS = 16
PARTS = 10_000
KINDS = ("school", "care", "mobileHomes", "airport", "hospital", "emergencyHospital")
# For the files that a new run replaces: see changes.py.
KINDS_OF = {1: KINDS[:5], VERSION: KINDS}
MOST = {"bytes": 4_000_000, "people": 100_000, "places": 50_000, "name": 200}


def parts(degrees):
    """Half up, like Math.round."""
    return math.floor(degrees * PARTS + 0.5)


def varints(numbers):
    out = bytearray()
    for n in numbers:
        n = int(n)
        while n > 127:
            out.append(n & 127 | 128)
            n >>= 7
        out.append(n)
    return bytes(out)


def people_by_square(lon, lat, people):
    """{(lat, lon): the people part of the file}"""
    import numpy as np

    west, south = np.floor(lon), np.floor(lat)
    east, north = (lon - west) * CELLS, (lat - south) * CELLS
    col, row = np.minimum(np.floor(east), CELLS - 1), np.minimum(np.floor(north), CELLS - 1)
    square = (south.astype("i8") + 90) * 360 + west.astype("i8") + 180
    key, at = np.unique(square * CELLS * CELLS + (row * CELLS + col).astype("i8"), return_inverse=True)
    count = np.bincount(at, people)
    # Where in the cell its people live on average.
    step = lambda along: np.minimum(np.floor(np.bincount(at, people * along) / count * STEPS), STEPS - 1).astype("i8")  # noqa: E731
    in_cell = (step(east - col) * STEPS + step(north - row)).astype("u1")
    if count.max() > MOST["people"]:
        sys.exit(f"{count.max():.0f} people in one cell: more than the app reads")

    out = {}
    square, cell = key // (CELLS * CELLS), key % (CELLS * CELLS)
    begins = np.append(np.unique(square, return_index=True)[1], len(square))
    for a, b in zip(begins, begins[1:]):
        body = varints([b - a]) + varints(np.diff(cell[a:b], prepend=0)) + in_cell[a:b].tobytes() + varints(count[a:b])
        out[int(square[a]) // 360 - 90, int(square[a]) % 360 - 180] = body
    return out


def places_by_square(places):
    """{(lat, lon): the places part of the file}"""
    squares = collections.defaultdict(lambda: {kind: [] for kind in KINDS})
    for place in places:
        north, east, name = parts(place["lat"]), parts(place["lon"]), place["name"] or ""
        if not (-90 * PARTS < north < 90 * PARTS and -180 * PARTS <= east < 180 * PARTS) or len(name) > MOST["name"] or name != clean(name):
            sys.exit(f"Not a place: {place}")
        squares[north // PARTS, east // PARTS][place["kind"]].append((north % PARTS, east % PARTS, name))
    return {square: pack_places(kinds) for square, kinds in squares.items()}


def pack_places(kinds):
    out, names = b"", []
    for kind in KINDS:
        found = sorted(kinds[kind])
        if len(found) > MOST["places"]:
            sys.exit(f"{len(found)} places of a kind in one square: more than the app reads")
        north = [n for n, _, _ in found]
        out += varints([len(found)]) + varints(b - a for a, b in zip([0, *north], north)) + varints(e for _, e, _ in found)
        names += [name for _, _, name in found]
    text = "\n".join(names).encode()
    return out + varints([len(text)]) + text


NOBODY = varints([0])
NOTHING = pack_places({kind: [] for kind in KINDS})


def pack(blocks, places):
    """{(lat, lon): the file before it is zipped}"""
    people, places = people_by_square(*blocks), places_by_square(places)
    out = {}
    for lat, lon in sorted({*people, *places}):
        out[lat, lon] = b"SP" + struct.pack("<Bbh", VERSION, lat, lon) + people.get((lat, lon), NOBODY) + places.get((lat, lon), NOTHING)
        if len(out[lat, lon]) > MOST["bytes"]:
            sys.exit(f"{lat}_{lon} is bigger than the app reads")
    return out


def replace(file, data):
    """Writes a file whole or not at all, also when the disk is full or someone stops it."""
    part = file.with_name(file.name + ".part")
    part.write_bytes(data)
    part.replace(file)


def zipped(raw):
    # No time in it, so that the same contents make the same file.
    return gzip.compress(raw, 9, mtime=0)


def contents(file):
    """What is in a file, unzipped. None when it isn't there or was written only halfway."""
    try:
        return gzip.decompress(file.read_bytes()) or None
    except (OSError, EOFError, zlib.error):
        return None


def read_places(file):
    """(kind, north, east, name) of every place in a file of any version, in parts of a degree. Nothing for half of one."""
    raw = contents(file)
    if not raw or raw[:2] != b"SP" or raw[2] not in KINDS_OF:
        return []
    at = 6

    def varint():
        nonlocal at
        n = shift = 0
        while True:
            byte = raw[at]
            at += 1
            n |= (byte & 127) << shift
            if byte < 128:
                return n
            shift += 7

    lat, lon = struct.unpack("<bh", raw[3:6])
    cells = varint()
    for _ in range(cells):
        varint()
    at += cells
    for _ in range(cells):
        varint()
    found = []
    for kind in KINDS_OF[raw[2]]:
        north, norths = 0, []
        for _ in range(varint()):
            north += varint()
            norths.append(north)
        found += [(kind, lat * PARTS + north, lon * PARTS + varint()) for north in norths]
    varint()
    names = raw[at:].decode().split("\n") if found else []
    return [(*place, name) for place, name in zip(found, names, strict=True)]
