"""The small creeks for our own background map: their lines and names from the US Geological Survey's National Hydrography
Dataset (public domain), for where OpenStreetMap has none. One in three flash flood warnings names a creek. The dataset
is finished and doesn't change anymore, so this runs once; ./creeks.ts puts them into each month's tiles.

    python3 -I scripts/own-map/creeks.py --out DIR Kentucky Kansas        (--keep: the downloads stay in --work)

One state after the other, with what's found so far on disk, so all of them fit. It stops above --most MB.

Writes DIR/creeks-1/{x}-{y}.json.gz for each square of zoom 6: by square of zoom 10 a list of [name, km, x, y, dx, dy, ...]
(km: how long the whole creek is), in steps of 1/32768 of that square (about a meter), a line cut where it leaves the square."""
import argparse, gzip, json, math, os, shutil, struct, time, urllib.request, zipfile
from collections import defaultdict

URL = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Hydrography/NHD/State/Shape/NHD_H_%s_State_Shape.zip"
FOLDER = "creeks-1"
# Streams, canals and ditches, and the lines through ponds (up to so many km), which would be gaps. Not those through lakes and wide rivers: the map has them as water.
KINDS = {"460", "336"}
THROUGH, POND = "558", 1.0
BITS = 15
ONE = 1 << BITS
WORLD = ONE << 10
# How far a line may be from the survey's, in steps.
OFF = 4


def steps(lon, lat):
    return ((lon + 180) / 360 * WORLD, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * WORLD)


def simpler(p):
    """Fewer points, none further than OFF from the line (Douglas and Peucker)."""
    keep, todo = {0, len(p) - 1}, [(0, len(p) - 1)]
    while todo:
        a, b = todo.pop()
        (ax, ay), (bx, by) = p[a], p[b]
        dx, dy = bx - ax, by - ay
        long = dx * dx + dy * dy
        far, at = OFF * OFF, None
        for i in range(a + 1, b):
            x, y = p[i][0] - ax, p[i][1] - ay
            t = min(1, max(0, (x * dx + y * dy) / long)) if long else 0
            d = (x - t * dx) ** 2 + (y - t * dy) ** 2
            if d > far:
                far, at = d, i
        if at is not None:
            keep.add(at)
            todo += [(a, at), (at, b)]
    return [p[i] for i in sorted(keep)]


def reaches(path):
    """(id, name, points) of every named creek in a state's file."""
    z = zipfile.ZipFile(path)
    for k in range(100):
        try:
            table = z.open(f"Shape/NHDFlowline_{k}.dbf")
        except KeyError:
            if k:
                return
            table = z.open("Shape/NHDFlowline.dbf")
        shapes = z.open(table.name[:-4] + ".shp")
        count, head, size = struct.unpack("<IHH", table.read(32)[4:12])
        fields, at, where = table.read(head - 32), 1, {}
        for i in range(0, len(fields) - 1, 32):
            if fields[i] == 13:
                break
            where[fields[i : i + 11].split(b"\0")[0].decode().lower()] = slice(at, at + fields[i + 16])
            at += fields[i + 16]
        shapes.read(100)
        for _ in range(count):
            row = table.read(size)
            shape = shapes.read(struct.unpack(">i", shapes.read(8)[4:])[0] * 2)
            get = lambda f: row[where[f]].decode("utf8", "replace").strip()
            name = get("gnis_name")
            # The last digit of the kind of shape: 3 is a line, also one with heights.
            if not name or shape[0] % 10 != 3 or not (get("ftype") in KINDS or (get("ftype") == THROUGH and float(get("lengthkm") or 99) <= POND)):
                continue
            parts, points = struct.unpack("<ii", shape[36:44])
            starts = [*struct.unpack(f"<{parts}i", shape[44 : 44 + 4 * parts]), points]
            xy = struct.unpack(f"<{points * 2}d", shape[44 + 4 * parts : 44 + 4 * parts + 16 * points])
            for n, (a, b) in enumerate(zip(starts, starts[1:])):
                yield f"{get('permanent_')}/{n}", name, [steps(xy[2 * i], xy[2 * i + 1]) for i in range(a, b)]


def joined(lines):
    """Reaches that go on into each other as one: a name needs room along its line. Where two creeks of a name meet, any two."""
    ends = defaultdict(list)
    for i, l in enumerate(lines):
        ends[l[0]].append(i)
    used, out = set(), []
    begins = {l[-1] for l in lines}
    for i in sorted(range(len(lines)), key=lambda i: lines[i][0] in begins):
        if i in used:
            continue
        line = list(lines[i])
        used.add(i)
        while (go := next((j for j in ends[line[-1]] if j not in used), None)) is not None:
            used.add(go)
            line += lines[go][1:]
        out.append(line)
    return out


def cut(line):
    """The pieces of a line in each square of zoom 10, with the point where it crosses in both."""
    pieces, square, now = [], None, []
    for a, b in zip(line, line[1:]):
        cuts = sorted({0.0, 1.0, *(t for d in (0, 1) if a[d] != b[d] for e in range(int(min(a[d], b[d]) // ONE) + 1, int(max(a[d], b[d]) // ONE) + 1) if 0 < (t := (e * ONE - a[d]) / (b[d] - a[d])) < 1)})
        for s, t in zip(cuts, cuts[1:]):
            p, q = ((a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u) for u in (s, t))
            here = (int((p[0] + q[0]) / 2 // ONE), int((p[1] + q[1]) / 2 // ONE))
            if here != square:
                if now:
                    pieces.append((square, now))
                square, now = here, [p]
            now.append(q)
    if now:
        pieces.append((square, now))
    return pieces


def add(folder, lines):
    """Adds lines of JSON to the files they belong in."""
    os.makedirs(folder, exist_ok=True)
    for name, rows in lines.items():
        with open(f"{folder}/{name}", "a", encoding="utf8") as f:
            f.writelines(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n" for r in rows)


def rows(path):
    with open(path, encoding="utf8") as f:
        yield from map(json.loads, f)


def download(state, path):
    for k in range(4):
        try:
            urllib.request.urlretrieve(URL % state, path + ".part")
            return os.rename(path + ".part", path)
        except OSError:
            if k == 3:
                raise
            time.sleep(20 * 2**k)


def main():
    ask = argparse.ArgumentParser()
    ask.add_argument("--out", required=True)
    ask.add_argument("--work", default="creeks-work")
    ask.add_argument("--keep", action="store_true")
    ask.add_argument("--most", type=float, default=300)
    ask.add_argument("states", nargs="+")
    a = ask.parse_args()
    found, pieces, out = f"{a.work}/found", f"{a.work}/pieces", f"{a.out}/{FOLDER}"
    for folder in (found, pieces, out):
        shutil.rmtree(folder, ignore_errors=True)
        os.makedirs(folder)
    for state in a.states:
        path = f"{a.work}/{state}.zip"
        if not os.path.exists(path):
            download(state, path)
        count, by = 0, defaultdict(list)
        for id, name, line in reaches(path):
            if len(line) < 2:
                continue
            count += 1
            # Ends that meet are the same to the step, and stay where they are.
            line = [tuple(map(round, p)) for p in simpler(line)]
            by[f"{line[0][0] >> BITS + 4}-{line[0][1] >> BITS + 4}"].append([id, name, [v for p in line for v in p]])
        add(found, by)
        if not a.keep:
            os.remove(path)
        print(f"{state}: {count} reaches", flush=True)
    for file in sorted(os.listdir(found)):
        names, seen, by = defaultdict(list), set(), defaultdict(list)
        for id, name, v in rows(f"{found}/{file}"):
            # Neighbours have each other's rivers along the border.
            if id not in seen:
                seen.add(id)
                names[name].append(list(zip(v[::2], v[1::2])))
        for name, lines in names.items():
            for line in joined(lines):
                middle = line[len(line) // 2][1] / WORLD
                km = round(sum(math.dist(p, q) for p, q in zip(line, line[1:])) * 40075 / WORLD / math.cosh(math.pi * (1 - 2 * middle)), 1)
                for square, piece in cut(line):
                    points = [(min(ONE, max(0, round(x - square[0] * ONE))), min(ONE, max(0, round(y - square[1] * ONE)))) for x, y in piece]
                    flat = [name, km, *points[0]]
                    for (x0, y0), (x1, y1) in zip(points, points[1:]):
                        if (x0, y0) != (x1, y1):
                            flat += [x1 - x0, y1 - y0]
                    if len(flat) > 4:
                        by[f"{square[0] >> 4}-{square[1] >> 4}"].append([f"{square[0]}-{square[1]}", flat])
        add(pieces, by)
    total = squares = lines = 0
    for file in sorted(os.listdir(pieces)):
        cells = defaultdict(list)
        for square, flat in rows(f"{pieces}/{file}"):
            cells[square].append(flat)
            lines += 1
        data = gzip.compress(json.dumps(cells, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0)
        total += len(data)
        squares += len(cells)
        if total > a.most * 1e6:
            raise SystemExit(f"More than {a.most:.0f} MB")
        with open(f"{out}/{file}.json.gz", "wb") as f:
            f.write(data)
    print(f"{len(os.listdir(out))} files, {squares} squares, {lines} lines, {total / 1e6:.1f} MB")


main()
