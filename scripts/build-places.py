#!/usr/bin/env python3
"""
Makes the files that say who lives and what is mapped where: public/places/, one for each square degree, their list,
src/lib/places/squares.ts, and the years of the places, years.ts beside it. src/lib/places/format.ts says how a file
looks.

  python3 scripts/build-places.py --blocks DIR --lists FILE...
  python3 scripts/build-places.py --sample     writes the file src/lib/places/format.test.ts compares with

--blocks  a folder with one .npz for each state: lon, lat and pop of every block of the 2020 Census
--lists   places as JSON lines: {"kind": "school", "name": "Mayfield High School", "lat": 36.7312, "lon": -88.6509,
          "year": 2025}; the name may be null, and anything else in a line is left alone. They are merged and cleaned
          already: nothing is dropped here.

Needs numpy. A file's name has the checksum of its contents, so what didn't change keeps its name, and with it the
copies phones and Cloudflare have. Afterwards: npx vitest run src/lib/places
"""
import argparse
import collections
import gzip
import json
import math
import re
import struct
import sys
import zlib
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/places"
CODE = ROOT / "src/lib/places"
SAMPLE = CODE / "__fixtures__/sample.json"

# As in src/lib/places/format.ts.
VERSION = 1
CELLS = 200
STEPS = 16
PARTS = 10_000
KINDS = ("school", "care", "mobileHomes", "airport", "hospital")
MOST = {"bytes": 4_000_000, "people": 100_000, "places": 50_000, "name": 200}

# Where --blocks counts everyone: the 48 states and D.C., Alaska on both sides of the date line, Hawaii, Puerto Rico.
# [west, south, east, north]. The Virgin Islands, Guam, the Northern Marianas and American Samoa have a census of
# their own, so there is no answer there.
COUNTED = [(-127, 23, -65, 50), (-180, 50, -129, 72), (170, 50, 180, 55), (-179, 18, -153, 30), (-69, 17, -65, 20)]
# The published counts: the 50 states and D.C., and Puerto Rico.
EVERYONE = 331_449_281 + 3_285_874


def varints(numbers):
    out = bytearray()
    for n in numbers:
        n = int(n)
        while n > 127:
            out.append(n & 127 | 128)
            n >>= 7
        out.append(n)
    return bytes(out)


def people_by_square(lon, lat, pop):
    """{(lat, lon): the people part of the file}"""
    some = pop > 0
    lon, lat, pop = lon[some], lat[some], pop[some].astype("f8")
    west, south = np.floor(lon), np.floor(lat)
    east, north = (lon - west) * CELLS, (lat - south) * CELLS
    col, row = np.minimum(np.floor(east), CELLS - 1), np.minimum(np.floor(north), CELLS - 1)
    square = (south.astype("i8") + 90) * 360 + west.astype("i8") + 180
    key, at = np.unique(square * CELLS * CELLS + (row * CELLS + col).astype("i8"), return_inverse=True)
    people = np.bincount(at, pop)
    step = lambda along: np.minimum(np.floor(np.bincount(at, pop * along) / people * STEPS), STEPS - 1).astype("i8")  # noqa: E731
    in_cell = (step(east - col) * STEPS + step(north - row)).astype("u1")
    if people.max() > MOST["people"]:
        sys.exit(f"{people.max():.0f} people in one cell: more than the app reads")

    out = {}
    square, cell = key // (CELLS * CELLS), key % (CELLS * CELLS)
    begins = np.append(np.unique(square, return_index=True)[1], len(square))
    for a, b in zip(begins, begins[1:]):
        body = varints([b - a]) + varints(np.diff(cell[a:b], prepend=0)) + in_cell[a:b].tobytes() + varints(people[a:b])
        out[int(square[a]) // 360 - 90, int(square[a]) % 360 - 180] = body
    return out


def places_by_square(places):
    """{(lat, lon): the places part of the file}"""
    squares = collections.defaultdict(lambda: {kind: [] for kind in KINDS})
    for p in places:
        # Half up, like Math.round.
        north, east = (math.floor(p[k] * PARTS + 0.5) for k in ("lat", "lon"))
        name = " ".join((p.get("name") or "").split())
        if not (-90 * PARTS < north < 90 * PARTS and -180 * PARTS <= east < 180 * PARTS) or len(name) > MOST["name"]:
            sys.exit(f"Not a place: {p}")
        squares[north // PARTS, east // PARTS][p["kind"]].append((north % PARTS, east % PARTS, name))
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


def zipped(raw):
    # No time in it, so that the same contents make the same file.
    return gzip.compress(raw, 9, mtime=0)


def read_blocks(folder):
    files = [np.load(f) for f in sorted(folder.glob("*.npz"))]
    if not files:
        sys.exit(f"No .npz in {folder}")
    return [np.concatenate([f[name] for f in files]) for name in ("lon", "lat", "pop")]


def counted(lat, lon):
    return any(w <= lon < e and s <= lat < n for w, s, e, n in COUNTED)


def write_code(file, name, body):
    """Puts a new value in one of the app's own files, and leaves the rest of it alone."""
    text, n = re.subn(rf"(export const {name}: [^=]* = )(\[.*?\]|\{{.*?\}});\n", lambda m: f"{m[1]}{body};\n", file.read_text(encoding="utf-8"), flags=re.S)
    if n != 1:
        sys.exit(f"{file} has no {name}")
    file.write_text(text, encoding="utf-8", newline="\n")


def write_index(sums):
    rows = collections.defaultdict(list)
    for (lat, lon), total in sums.items():
        rows[lat].append(f'"{lat}_{lon}": "{total}",')
    boxes = "\n".join(f"  [{w}, {s}, {e}, {n}]," for w, s, e, n in COUNTED)
    listed = "\n".join("  " + " ".join(row) for row in rows.values())
    write_code(CODE / "squares.ts", "COUNTED", f"[\n{boxes}\n]")
    write_code(CODE / "squares.ts", "SQUARES", f"{{\n{listed}\n}}")


def write_years(places):
    years = {kind: sorted({int(p["year"]) for p in places if p["kind"] == kind}) for kind in KINDS}
    said = {kind: f"{y[0]}–{y[-1]}" if len(y) > 1 else str(*y) for kind, y in years.items()}
    body = "\n".join(f'  {kind}: "{text}",' for kind, text in said.items())
    write_code(CODE / "years.ts", "LIST_YEARS", f"{{\n{body}\n}}")
    return said


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("--blocks", type=Path)
    ask.add_argument("--lists", type=Path, nargs="+")
    ask.add_argument("--sample", action="store_true")
    how = ask.parse_args()

    if how.sample:
        sample = json.loads(SAMPLE.read_text(encoding="utf-8"))
        blocks = [np.array([p[name] for p in sample["people"]], dtype="f8") for name in ("lon", "lat", "people")]
        [raw] = pack(blocks, sample["places"]).values()
        SAMPLE.with_suffix(".bin").write_bytes(zipped(raw))
        return
    if not how.blocks or not how.lists:
        ask.error("--blocks and --lists, or --sample")

    blocks = read_blocks(how.blocks)
    if (total := int(blocks[2].sum())) != EVERYONE:
        sys.exit(f"--blocks has {total:,} people, not the {EVERYONE:,} of the 2020 Census: a state is missing, or twice")
    lon, lat = np.floor(blocks[0]), np.floor(blocks[1])
    if outside := [s for s in {*zip(lat.tolist(), lon.tolist())} if not counted(*s)]:
        sys.exit(f"People in squares outside COUNTED: {outside}")
    places = [json.loads(line) for file in how.lists for line in file.read_text(encoding="utf-8").splitlines() if line.strip()]

    OUT.mkdir(parents=True, exist_ok=True)
    sums, sizes, kept = {}, [], set()
    for (lat, lon), raw in pack(blocks, places).items():
        sums[lat, lon] = f"{zlib.crc32(raw):08x}"
        file = OUT / f"{lat}_{lon}.{sums[lat, lon]}.bin"
        # The same contents zipped by another version of zlib may look different: the file there is stays.
        if not file.exists():
            file.write_bytes(zipped(raw))
        kept.add(file)
        sizes.append((file.stat().st_size, len(raw), file.name))
    for file in {*OUT.glob("*.bin")} - kept:
        file.unlink()
    write_index(sums)
    years = write_years(places)

    print(f"{total:,} people, {len(places):,} places:")
    for kind, n in collections.Counter(p["kind"] for p in places).items():
        print(f"  {n:,} {kind}, {years[kind]}")
    size = sorted(s for s, _, _ in sizes)
    print(f"{len(size):,} files, {sum(size) / 1e6:.1f} MB; half under {size[len(size) // 2] / 1e3:.0f} kB, the biggest {max(sizes)}")


if __name__ == "__main__":
    main()
