"""Writes public/names/1/counties.json: the name of every US county, parish, borough, census area and municipio with the
point where it is written, how wide the county is there, and its number (FIPS), for Radar's map.

pip install numpy && python -I scripts/make-county-names.py

From the Census Bureau's cartographic boundaries of 2024 (public domain). Connecticut's are those of 2021: since 2022 the
Census has nine planning regions there, but warnings, and people, still name the eight counties. Independent cities are
left out, the map has them as cities. A new file gets a new folder: browsers keep one for a year.
"""

import io
import json
import math
import pathlib
import struct
import urllib.request
import zipfile

import numpy as np

URL = "https://www2.census.gov/geo/tiger/GENZ{0}/shp/cb_{0}_us_county_500k.zip"
OUT = pathlib.Path(__file__).parent.parent / "public/names/1/counties.json"
# What stands behind the name where it isn't "County", by the Census's own code for it.
KINDS = {"06": "", "15": "Parish", "13": "Municipio", "04": "Borough", "05": "Census Area", "12": "Municipality", "03": "City and Borough", "10": "Island", "07": "District"}


def counties(year):
    with urllib.request.urlopen(URL.format(year), timeout=120) as answer:
        files = zipfile.ZipFile(io.BytesIO(answer.read()))
    name = f"cb_{year}_us_county_500k"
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


def area(ring):
    x, y = ring[:, 0], ring[:, 1]
    return float(np.sum(x[:-1] * y[1:] - x[1:] * y[:-1])) / 2


def spot(rings):
    """The middle of the widest place for a line of text in the largest part, and how wide it is there, in degrees."""
    # Outer rings run clockwise in these files. The Aleutians' far end lies past 180 degrees.
    outer = max((r for r in rings if area(r) < 0), key=lambda r: -area(r))
    holes = [r for r in rings if area(r) > 0]
    low, high = outer[:, 1].min(), outer[:, 1].max()
    squash = math.cos(math.radians((low + high) / 2))
    best = None
    for y in np.linspace(low, high, 62)[1:-1]:
        cuts = []
        for ring in [outer, *holes]:
            a, b = ring[:-1], ring[1:]
            over = (a[:, 1] > y) != (b[:, 1] > y)
            a, b = a[over], b[over]
            cuts += list(a[:, 0] + (y - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1]))
        cuts.sort()
        for left, right in zip(cuts[::2], cuts[1::2]):
            x, wide = (left + right) / 2, (right - left) * squash
            if wide < 0.01:
                continue
            # Room above and below too, a third of the width being enough; and rather in the middle than at an end.
            edge = np.vstack([outer, *holes])
            near = np.abs(edge[:, 0] - x) * squash < wide / 4
            high_room = np.abs(edge[near, 1] - y).min() if near.any() else wide
            score = min(wide, 3 * high_room) - 0.25 * abs(y - (low + high) / 2)
            if best is None or score > best[0]:
                best = (score, x, y, right - left)
    return best[1:]


rows = [(v, r) for v, r in counties(2024) if v["STUSPS"] != "CT"] + [(v, r) for v, r in counties(2021) if v["STUSPS"] == "CT"]
kinds = list(KINDS.values())
out = {"kinds": kinds, "id": [], "name": [], "kind": [], "lon": [], "lat": [], "wide": []}
last = 0
for values, rings in sorted(rows, key=lambda row: row[0]["GEOID"]):
    if values["LSAD"] not in KINDS:
        continue
    x, y, wide = spot(rings)
    number = int(values["GEOID"])
    # Each number as what it adds to the one before: that packs to a third.
    out["id"].append(number - last)
    last = number
    out["name"].append(values["NAME"])
    out["kind"].append(kinds.index(KINDS[values["LSAD"]]))
    out["lon"].append(round(x, 2))
    out["lat"].append(round(y, 2))
    out["wide"].append(round(wide * 100))
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", "utf8")
print(len(out["name"]), "names,", OUT.stat().st_size, "bytes")
