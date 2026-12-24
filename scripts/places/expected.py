"""
What is in the real warnings the tests use (src/lib/places/__fixtures__/warnings.json), counted the slow way: every place
of the lists against every line of the shape, without the files or any of the app's code. So the tests can say whether
the app finds exactly the same.
"""
import json
import zlib

from .files import KINDS, PARTS, parts


def inside(lon, lat, polygons):
    """Even-odd over all rings: a warning has no polygons over each other."""
    odd = False
    for polygon in polygons:
        for ring in polygon:
            for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
                if (y1 > lat) != (y2 > lat) and lon < x1 + (lat - y1) * (x2 - x1) / (y2 - y1):
                    odd = not odd
    return odd


def write(file, places):
    """Renews "places": how many of each kind, and a checksum of their positions and names."""
    warnings = json.loads(file.read_text(encoding="utf-8"))
    for warning in warnings:
        shape = warning["shape"]
        polygons = shape["coordinates"] if shape["type"] == "MultiPolygon" else [shape["coordinates"]]
        found = {kind: [] for kind in KINDS}
        for place in places:
            # Where the file has it, at most 6 m from the list.
            north, east = parts(place["lat"]), parts(place["lon"])
            if inside(east / PARTS, north / PARTS, polygons):
                found[place["kind"]].append(f"{north} {east} {place['name'] or ''}\n")
        warning["places"] = {kind: [len(lines), f"{zlib.crc32(''.join(sorted(lines)).encode()):08x}"] for kind, lines in found.items()}
    file.write_text("[\n" + ",\n".join(json.dumps(warning, ensure_ascii=False) for warning in warnings) + "\n]\n", encoding="utf-8")
