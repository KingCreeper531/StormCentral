"""Reads the Census Bureau's shapefiles, for the scripts that make the map's names."""

import io
import struct
import urllib.request
import zipfile

import numpy as np


def shapes(url):
    """(values, lines or rings) of every row of a zipped shapefile."""
    with urllib.request.urlopen(url, timeout=300) as answer:
        files = zipfile.ZipFile(io.BytesIO(answer.read()))
    name = url.rsplit("/", 1)[1][:-4]
    table, shapes = files.read(name + ".dbf"), files.read(name + ".shp")
    count, head, width = struct.unpack("<IHH", table[4:12])
    fields, at = [], 32
    while table[at] != 13:
        fields.append((table[at : at + 11].split(b"\0")[0].decode(), table[at + 16]))
        at += 32
    place = 100
    for i in range(count):
        row, at, values = table[head + i * width + 1 : head + (i + 1) * width], 0, {}
        for field, length in fields:
            values[field] = row[at : at + length].decode("utf8").strip()
            at += length
        size = struct.unpack(">I", shapes[place + 4 : place + 8])[0] * 2
        shape = shapes[place + 8 : place + 8 + size]
        place += 8 + size
        parts, points = struct.unpack("<II", shape[36:44])
        starts = [*struct.unpack(f"<{parts}I", shape[44 : 44 + 4 * parts]), points]
        xy = np.frombuffer(shape, "<f8", points * 2, 44 + 4 * parts).reshape(-1, 2)
        yield values, [xy[a:b] for a, b in zip(starts, starts[1:])]
