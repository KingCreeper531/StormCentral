"""
What Overture Maps knows about hospitals and care homes, read out of its big files on Amazon over the net.

  places     hospitals and homes for the elderly, each with its name, address and point
  others     schools and mobile home parks, only to check with: which of them have closed
  grounds    hospital grounds from OpenStreetMap, only to check with too: nothing of them goes into our files
  addresses  exact points of the street addresses we ask for

It takes most of an hour, and then they stay in the work folder. A search that was stopped goes on where it was.
"""
import collections
import concurrent.futures
import json
import re
import struct
import threading
import zlib

from .addresses import alike, joined, street
from .near import Near
from .net import Remote, bucket

BUCKET = "https://overturemaps-us-west-2.s3.amazonaws.com/"
# [west, south, east, north] of the states, Puerto Rico with the Virgin Islands, Guam with the Marianas, and Samoa.
US = [(-125, 24, -66.5, 49.5), (-180, 51, -129, 72), (-161, 18.5, -154, 22.6), (-68, 17.5, -64.4, 18.7), (144, 13, 146.5, 16), (-171.5, -15, -168, -13)]
COUNTRIES = {"US", "PR", "VI", "GU", "MP", "AS"}
OF_USE = re.compile(r"hospital|emergency_|medical_center|nursing|assisted|retirement|senior|memory_care|rehabilitation|(^|_)elder")

OTHERS = re.compile(r"school|montessori|kindergarten|child_care|day_care|academy|education|learning|mobile_home|trailer_park|manufactured_home")

# Every row names its license. Only these give us points: some states' and counties' addresses are proprietary, and a few
# counties under CC BY would each need a credit, for two points altogether. src/lib/places/credits.ts has the licenses.
FREE = re.compile(r"LicenseRef-Public-Domain-US(-[A-Z]{2}-Law)?|CC0-1\.0|PDDL-1\.0|CDLA-Permissive-2\.0|Apache-2\.0")


def newest():
    return bucket(BUCKET, "release/", "/")[-1].split("/")[1]


def point(shape):
    """Longitude and latitude of a point written as WKB."""
    order = "<" if shape[0] else ">"
    if struct.unpack(order + "I", shape[1:5])[0] != 1:
        raise ValueError("not a point")
    return struct.unpack(order + "dd", shape[5:21])


def origins(sources):
    """Whose data a row is, and under which license."""
    return sorted({f"{source['dataset']}, {source.get('license')}" for source in sources or []})


def free(origins):
    return bool(origins) and all(FREE.fullmatch(origin.rsplit(", ", 1)[1]) for origin in origins)


class Block:
    """A block of rows in one of the files. Its columns lie side by side, so `fetch` gets a few in one request."""

    def __init__(self, file, remote, number, columns):
        self.file, self.remote, self.number, self.columns = file, remote, number, columns
        self.about = file.metadata.row_group(number)

    def range(self, column):
        found = self.about.column(self.columns[column]).statistics
        return (found.min, found.max) if found and found.has_min_max else None

    def box(self):
        return tuple(self.range(f"bbox.{side}")[side.endswith("max")] for side in ("xmin", "ymin", "xmax", "ymax"))

    def fetch(self, first, last):
        a, b = (self.about.column(self.columns[name]) for name in (first, last))
        begin = lambda column: column.dictionary_page_offset or column.data_page_offset  # noqa: E731
        self.remote.hold(begin(a), begin(b) + b.total_compressed_size)

    def read(self, *columns):
        return self.file.read_row_group(self.number, columns=[*columns])


def search(file, release, theme, touches, look):
    """Every row that `look` finds in the blocks whose box `touches` says yes to."""
    import pyarrow
    import pyarrow.parquet as parquet

    if file.exists():
        return json.loads(file.read_text(encoding="utf-8"))
    part, done = file.with_suffix(".part"), {}
    if part.exists():
        for line in part.read_text(encoding="utf-8").split("\n")[:-1]:  # what is after the last line break was cut off
            if line:
                name, rows = line.split("\t", 1)
                done[name] = json.loads(rows)
    print(f"  searching {theme} of Overture {release}", f"({len(done)} blocks are done)" if done else "", flush=True)
    with part.open("w", encoding="utf-8") as out, concurrent.futures.ThreadPoolExecutor(4) as pool:
        one_at_a_time = threading.Lock()

        def keep(name, rows):
            with one_at_a_time:
                done[name] = rows
                out.write(f"{name}\t{json.dumps(rows, ensure_ascii=False)}\n")
                out.flush()

        def one_file(key):
            remote = Remote(BUCKET + key, ahead=1 << 16)
            # The index at the end of the file.
            remote.hold(remote.size - 8, remote.size)
            index = int.from_bytes(remote.held[:4], "little") + 8
            remote.hold(remote.size - index, remote.size)
            table = parquet.ParquetFile(pyarrow.PythonFile(remote, mode="r"), pre_buffer=False)
            columns = {table.metadata.schema.column(i).path: i for i in range(table.metadata.num_columns)}
            for number in range(table.metadata.num_row_groups):
                name, block = f"{key.rsplit('/', 1)[-1]}#{number}", Block(table, remote, number, columns)
                if name not in before and touches(*block.box()):
                    keep(name, look(block))

        before = {*done}
        for name, rows in [*done.items()]:
            keep(name, rows)
        try:
            # Mostly waiting for the net, so four files side by side.
            for _ in pool.map(one_file, bucket(BUCKET, f"release/{release}/{theme}/")):
                pass
        except BaseException:
            pool.shutdown(cancel_futures=True)
            raise
    # In the files' own order, whichever came first.
    in_order = sorted(done, key=lambda name: (name.split("#")[0], int(name.split("#")[1])))
    rows = [row for name in in_order for row in done[name]]
    file.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    part.unlink()
    return rows


def in_us(west, south, east, north):
    return any(west <= e and east >= w and south <= n and north >= s for w, s, e, n in US)


def find_places(block):
    names = list(block.columns)
    block.fetch(names[0], names[-1])
    kinds = [row["taxonomy"]["primary"] if row["taxonomy"] else None for row in block.read("taxonomy.primary").to_pylist()]
    wanted = [i for i, kind in enumerate(kinds) if kind and OF_USE.search(kind)]
    if not wanted:
        return []
    columns = ("geometry", "confidence", "names.primary", "addresses", "operating_status", "sources", "phones")
    found = []
    for i, row in zip(wanted, block.read(*columns).take(wanted).to_pylist()):
        address = (row["addresses"] or [{}])[0]
        if address.get("country") in COUNTRIES:
            lon, lat = point(row["geometry"])
            found.append(
                dict(
                    name=(row["names"] or {}).get("primary") or "", kind=kinds[i], lon=round(lon, 6), lat=round(lat, 6),
                    sure=row["confidence"] or 0, status=row["operating_status"], street=address.get("freeform"),
                    town=address.get("locality") or "", zip=(address.get("postcode") or "")[:5], state=(address.get("region") or "")[-2:].upper(),
                    phone=(row["phones"] or [""])[0], origins=origins(row["sources"]),
                )
            )  # fmt: skip
    return found


def find_others(block):
    """[name, longitude, latitude, whether it is open, kind] of schools and parks, in as few bytes as that takes."""
    block.fetch("operating_status", "taxonomy.primary")
    rows = block.read("operating_status", "taxonomy.primary").to_pylist()
    wanted = [i for i, row in enumerate(rows) if row["taxonomy"] and OTHERS.search(row["taxonomy"]["primary"] or "")]
    if not wanted:
        return []
    block.fetch("names.primary", "names.primary")
    names = block.read("names.primary").take(wanted).to_pylist()
    block.fetch("bbox.xmin", "bbox.ymin")
    boxes = block.read("bbox.xmin", "bbox.ymin").take(wanted).to_pylist()
    found = []
    for i, row, box in zip(wanted, names, boxes):
        lon, lat = box["bbox"]["xmin"], box["bbox"]["ymin"]
        if row["names"] and in_us(lon, lat, lon, lat):
            found.append([row["names"]["primary"], round(lon, 5), round(lat, 5), rows[i]["operating_status"], rows[i]["taxonomy"]["primary"]])
    return found


MARKED = "marked as closed for good by Overture: has it?"


class Closed:
    """
    The places that are marked as closed for good, to ask about one of ours from an older list. Overture writes a second
    entry when a place gets a new name or owner: then it is still there. Only a reason to look: of 24 schools and homes with
    this mark that were looked up, 9 had closed, 5 were open by a newer official list or their own page, and about 10 nothing
    was found. Those that have closed are in by_hand.py.
    """

    def __init__(self, places):
        self.near = Near(places, lambda one: (one["lon"], one["lat"]))

    def has(self, name, at):
        around = self.near.within(at, 300)
        shut = any(away <= 100 and one["status"] == "permanently_closed" and alike(name, one["name"]) >= 0.75 for away, one in around)
        there = any(one["status"] != "permanently_closed" and (away <= 60 or alike(name, one["name"]) >= 0.5) for away, one in around)
        return shut and not there


def find_grounds(block):
    kinds = block.range("class")
    if kinds and not kinds[0] <= "hospital" <= kinds[1]:
        return []
    block.fetch("names.primary", list(block.columns)[-1])
    wanted = [i for i, kind in enumerate(block.read("class")["class"].to_pylist()) if kind == "hospital"]
    if not wanted:
        return []
    found = []
    for row in block.read("names.primary", "source_tags", "bbox").take(wanted).to_pylist():
        box = [round(row["bbox"][side], 6) for side in ("xmin", "ymin", "xmax", "ymax")]
        found.append(dict(name=(row["names"] or {}).get("primary") or "", box=box, emergency=dict(row["source_tags"] or []).get("emergency") == "yes"))
    return found


class Asked:
    """The addresses we want points for: (Street, ZIP code, about where) each."""

    def __init__(self, wanted):
        self.at = collections.defaultdict(set)
        self.cells = set()
        for asked, code, (lon, lat) in wanted:
            self.at[asked.number, joined(asked.name)].add((code, lon, lat))
            self.cells.add((int(lon // 0.25), int(lat // 0.25)))
        self.numbers, self.names = ({key[i] for key in self.at} for i in (0, 1))
        self.known = {}

    def touch(self, west, south, east, north):
        columns = range(int((west - 0.3) // 0.25), int((east + 0.3) // 0.25) + 1)
        rows = range(int((south - 0.3) // 0.25), int((north + 0.3) // 0.25) + 1)
        return any((x, y) in self.cells for x in columns for y in rows)

    def spelled(self, name):
        """A street without a house number, spelled our way: (name, directions, kind)."""
        if name not in self.known:
            if len(self.known) > 400_000:
                self.known.clear()
            found = street("1 " + re.sub(r"^\d+\s+(?=\S+ )", "", name)) if name else None
            spelled = self.known[name] = (joined(found.name), found.directions, found.kind) if found else ("", "", "")
            return spelled
        return self.known.get(name) or self.spelled(name)

    def find(self, block):
        import numpy as np

        block.fetch("street", "postcode")
        rows = block.read("street", "number", "postcode")
        streets, which_street = different(rows["street"])
        numbers, which_number = different(rows["number"])
        streets = [self.spelled(name) for name in streets]
        numbers = [re.sub(r"^0+(?=\d)", "", number.upper().strip()) for number in numbers]
        # Most rows are nobody we asked for: numpy leaves those out quickly.
        maybe = np.array([name in self.names for name, _, _ in streets])[which_street] & np.array([number in self.numbers for number in numbers])[which_number]
        wanted = [int(i) for i in np.nonzero(maybe)[0] if (numbers[which_number[i]], streets[which_street[i]][0]) in self.at]
        if not wanted:
            return []
        found, shapes, sources = [], block.read("geometry")["geometry"], block.read("sources")["sources"]
        for i in wanted:
            (lon, lat), number, (name, directions, kind) = point(shapes[i].as_py()), numbers[which_number[i]], streets[which_street[i]]
            for code in {code for code, near_lon, near_lat in self.at[number, name] if abs(near_lon - lon) < 0.4 and abs(near_lat - lat) < 0.3}:
                whose = "; ".join(origins(sources[i].as_py()))
                found.append([number, name, code, directions, kind, rows["postcode"][i].as_py(), round(lon, 6), round(lat, 6), whose])
        return found


def different(column):
    """The different values of a column, and for each row which of them it has."""
    column = column.combine_chunks().dictionary_encode()
    values = [value or "" for value in column.dictionary.to_pylist()] + [""]
    return values, column.indices.fill_null(len(values) - 1).to_numpy(zero_copy_only=False).astype(int)


def places(folder, release):
    return [place for place in search(folder / "places.json", release, "theme=places/type=place", in_us, find_places) if free(place["origins"])]


def others(folder, release):
    keys = ("name", "lon", "lat", "status", "kind")
    return [dict(zip(keys, row)) for row in search(folder / "others.json", release, "theme=places/type=place", in_us, find_others)]


def grounds(folder, release):
    return search(folder / "grounds.json", release, "theme=base/type=land_use", in_us, find_grounds)


def addresses(folder, release, wanted):
    """Everything it has for them, also what isn't `free`. Only what wasn't asked for before is searched for."""
    kept = folder / "addresses.json"
    known = json.loads(kept.read_text(encoding="utf-8")) if kept.exists() else {"asked": [], "found": []}
    before = {tuple(key) for key in known["asked"]}
    key = lambda one: (one[0].number, joined(one[0].name), one[1])  # noqa: E731
    new = [one for one in wanted if key(one) not in before]
    if new:
        asked = Asked(new)
        # A search that was stopped only goes on for the same addresses.
        part = folder / f"addresses-{zlib.crc32(repr(sorted({key(one) for one in new})).encode()):08x}.json"
        known["found"] += search(part, release, "theme=addresses/type=address", asked.touch, asked.find)
        known["asked"] += {key(one) for one in new}
        kept.write_text(json.dumps(known, ensure_ascii=False), encoding="utf-8")
        part.unlink()
    return known["found"]
