#!/usr/bin/env python3
"""
Makes the files that say who lives and what is mapped where: public/places/, one for each square degree, their list,
src/lib/places/squares.ts, beside it the years of the lists (years.ts) and where one is missing (gaps.ts), and what the tests with real warnings expect.
src/lib/places/format.ts says how a file looks.

  pip install numpy pyarrow
  python3 scripts/build-places.py --work DIR

It downloads the newest edition of every list, cleans and merges them, and says what is different from the files that are
there. Nothing is written before everything is read and checked. DIR, outside the repository, keeps the downloads (about
0.4 GB) and is the only thing that makes a second run short: the first one takes about an hour, most of it searching
Overture. It also gets lists/, one line for each place, left-out.jsonl, what isn't in and why, and changes.tsv.

  --fewer NAME   a list may be more than a tenth shorter than last time (scripts/places/sources.json), as often as needed
  --changed KIND more than a tenth of a kind (school, care, ...) may be gone, moved or renamed: look at changes.tsv first
  --sample       only writes the file src/lib/places/format.test.ts compares with

A new Medicare edition: go through scripts/places/by_hand.py too. Afterwards: npx vitest run src/lib/places
"""
import argparse
import collections
import json
import re
import sys
import time
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# The parts are found with python3 -I too, and leave nothing behind in the repository.
sys.path.insert(0, str(ROOT / "scripts"))
sys.dont_write_bytecode = True

import numpy as np  # noqa: E402

from places import airports, care, census, changes, expected, files, gaps, hospitals, medicare, net, overture, parks, schools, where  # noqa: E402
from places.names import Names  # noqa: E402

OUT = ROOT / "public/places"
CODE = ROOT / "src/lib/places"
SAMPLE = CODE / "__fixtures__/sample.json"
WARNINGS = CODE / "__fixtures__/warnings.json"
SOURCES = ROOT / "scripts/places/sources.json"

# Where everyone is counted: the 48 states and D.C., Alaska on both sides of the date line, Hawaii, Puerto Rico.
# [west, south, east, north]. The Virgin Islands, Guam, the Northern Marianas and American Samoa have a census of
# their own, so there is no answer there.
COUNTED = [(-127, 23, -65, 50), (-180, 50, -129, 72), (170, 50, 180, 55), (-179, 18, -153, 30), (-69, 17, -65, 20)]


def counted(lat, lon):
    return any(w <= lon < e and s <= lat < n for w, s, e, n in COUNTED)


def write_code(file, name, body):
    """Puts a new value in one of the app's own files, and leaves the rest of it alone."""
    text, n = re.subn(rf"(export const {name}: [^=]* = )(\[.*?\]|\{{.*?\}});\n", lambda m: f"{m[1]}{body};\n", file.read_text(encoding="utf-8"), flags=re.S)
    if n != 1:
        sys.exit(f"{file} has no {name}")
    files.replace(file, text.encode())


def write_index(sums):
    rows = collections.defaultdict(list)
    for (lat, lon), total in sums.items():
        rows[lat].append(f'"{lat}_{lon}": "{total}",')
    boxes = "\n".join(f"  [{w}, {s}, {e}, {n}]," for w, s, e, n in COUNTED)
    listed = "\n".join("  " + " ".join(row) for row in rows.values())
    write_code(CODE / "squares.ts", "COUNTED", f"[\n{boxes}\n]")
    write_code(CODE / "squares.ts", "SQUARES", f"{{\n{listed}\n}}")


def write_years(places):
    years = {kind: sorted({place["year"] for place in places if place["kind"] == kind}) for kind in files.KINDS}
    said = {kind: f"{found[0]}–{found[-1]}" if len(found) > 1 else str(*found) for kind, found in years.items()}
    body = "\n".join(f'  {kind}: "{text}",' for kind, text in said.items())
    write_code(CODE / "years.ts", "LIST_YEARS", f"{{\n{body}\n}}")
    return said


def licenses(point):
    """Overture's points only by their licenses: the lists have the names, up to three for each."""
    way, _, rows = point.partition(": ")
    return " ".join([way, *sorted({row.rsplit(", ", 1)[-1] for row in rows.split("; ")})])


def lines(file, rows):
    file.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows), encoding="utf-8")


def read_places(work, homes):
    """The five lists, each place with its kind. `homes`: where the people of each state live."""
    left = {kind: net.Left() for kind in files.KINDS}
    names, found = Names(), {}
    release = overture.newest()
    folder = work.folder / f"overture-{release}"
    folder.mkdir(exist_ok=True)
    others = overture.others(folder, release)
    work.rows("Overture schools and mobile home parks", len(others), release)
    is_park = lambda one: one["kind"] == "mobile_home_park"  # noqa: E731
    print("Schools", flush=True)
    found["school"], left["school"], known = schools.read(work, names, overture.Closed([one for one in others if not is_park(one)]))
    print("Airports", flush=True)
    found["airport"], left["airport"] = airports.read(work, names)
    print("Mobile home parks", flush=True)
    found["mobileHomes"], left["mobileHomes"] = parks.read(work, names, known, overture.Closed([one for one in others if is_park(one)]))
    print("Hospitals and care homes", flush=True)
    lists = medicare.Lists(work, release)
    listed = hospitals.Medicare(lists)
    # All at once: a search takes half an hour, for few or for many.
    lists.look_up(hospitals.addresses(listed) + care.addresses(lists))
    found["hospital"] = hospitals.read(lists, listed, left["hospital"])
    found["care"] = care.read(lists, left["care"])

    folder = work.folder / "lists"
    folder.mkdir(exist_ok=True)
    places = []
    for kind in files.KINDS:
        found[kind] = where.at_home(kind, found[kind], homes, left[kind])
        rows = [{"kind": kind, **place, "lat": round(place["lat"], 5), "lon": round(place["lon"], 5)} for place in found[kind]]
        rows.sort(key=lambda place: (place["lat"], place["lon"], place["id"]))
        lines(folder / f"{kind}.jsonl", rows)
        places += rows
        print(f"{kind}: {len(rows):,}. Not in:")
        for why, count in left[kind].most_common():
            print(f"  {count:,} {why}")
        if left[kind].look:
            print("Look at:")
            for row in left[kind].look:
                print(f"  {row['why']}: {row['name']}, {row['address']} ({row['id']}{', {:,} pupils'.format(row['pupils']) if 'pupils' in row else ''})")
        # src/lib/places/credits.ts has to have them all.
        if whose := collections.Counter(licenses(place["point"]) for place in found[kind] if "point" in place):
            print("Points from:")
            for name, count in whose.most_common():
                print(f"  {count:,} {name}")
    lines(work.folder / "left-out.jsonl", [{"kind": kind, **row} for kind in files.KINDS for row in getattr(left[kind], "rows", ())])
    for kind in files.KINDS:
        work.rows(f"Places: {kind}", len(found[kind]), time.strftime("%Y-%m-%d"))
    return places


def write_files(packed):
    """The files, and no others. Gives their sizes and checksums."""
    OUT.mkdir(parents=True, exist_ok=True)
    sums, sizes, kept = {}, [], set()
    for (lat, lon), raw in packed.items():
        sums[lat, lon] = f"{zlib.crc32(raw):08x}"
        file = OUT / f"{lat}_{lon}.{sums[lat, lon]}.bin"
        # The same contents zipped by another version of zlib may look different: the file there is stays, when it is whole.
        if files.contents(file) != raw:
            files.replace(file, files.zipped(raw))
        kept.add(file)
        sizes.append((file.stat().st_size, file.name))
    for file in {*OUT.iterdir()} - kept:
        file.unlink()
    write_index(sums)
    return sorted(sizes)


def build(folder, fewer, changed):
    last = json.loads(SOURCES.read_text(encoding="utf-8")) if SOURCES.exists() else {}
    if unknown := {*fewer} - {*last}:
        sys.exit(f"--fewer {', '.join(unknown)}: there is no such list. There are: {', '.join(last)}")
    work = net.Work(folder, last, fewer)
    print("People", flush=True)
    states = census.by_state(work)
    blocks = census.blocks(states)
    lon, lat = np.floor(blocks[0]), np.floor(blocks[1])
    if outside := [square for square in {*zip(lat.tolist(), lon.tolist())} if not counted(*square)]:
        sys.exit(f"People in squares outside COUNTED: {outside}")
    places = read_places(work, where.Homes({state: (lon, lat) for state, (lon, lat, _) in states.items()}))
    gaps.look_at([place for place in places if place["kind"] == "care"], states)
    packed = files.pack(blocks, places)

    print("Different from the files that are there:")
    before = [place for file in sorted(OUT.glob("*.bin")) for place in files.read_places(file)]
    after = [(place["kind"], files.parts(place["lat"]), files.parts(place["lon"]), place["name"] or "") for place in places]
    changes.report(before, after, work.folder / "changes.tsv", changed)

    old = {file.name for file in OUT.glob("*.bin")}
    sizes = write_files(packed)
    years = write_years(places)
    gaps.write(CODE / "gaps.ts", states, write_code)
    expected.write(WARNINGS, places)
    files.replace(SOURCES, (json.dumps(work.sources, indent=2, ensure_ascii=False) + "\n").encode())
    new = sum(name not in old for _, name in sizes)
    print(f"{blocks[2].sum():,} people and {len(places):,} places ({', '.join(f'{kind} {said}' for kind, said in years.items())})")
    total = sum(size for size, _ in sizes)
    print(f"{len(sizes):,} files, {new:,} of them new, {total / 1e6:.1f} MB; half under {sizes[len(sizes) // 2][0] / 1e3:.0f} kB, the biggest {sizes[-1]}")


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("--work", type=Path, metavar="DIR")
    ask.add_argument("--fewer", action="append", default=[], metavar="NAME")
    ask.add_argument("--changed", action="append", default=[], choices=files.KINDS)
    ask.add_argument("--sample", action="store_true")
    how = ask.parse_args()
    if how.sample:
        sample = json.loads(SAMPLE.read_text(encoding="utf-8"))
        blocks = [np.array([row[name] for row in sample["people"] if row["people"]], dtype="f8") for name in ("lon", "lat", "people")]
        [raw] = files.pack(blocks, sample["places"]).values()
        SAMPLE.with_suffix(".bin").write_bytes(files.zipped(raw))
    elif how.work:
        build(how.work.resolve(), how.fewer, how.changed)
    else:
        ask.error("--work DIR, or --sample")


if __name__ == "__main__":
    main()
