#!/usr/bin/env python3
"""
Makes the shapes of the National Weather Service's zones (lib/zones/format.ts, ARCHITECTURE.md "Zone shapes"):

    python3 scripts/zones/build.py            from the files the service's own map uses today
    python3 scripts/zones/build.py --check    only says whether those are other ones than ours (exit code 3)
                                                  or, with files after it, than what these say (sources.json)

Public forecast zones, counties, fire weather, coastal and offshore zones are five files that share most of their
borders. They're laid over each other once and cut into cells, each the piece of land or water that has the same zones
everywhere. A zone is a list of cells. The cells are simplified together, so neighbors keep one border between them,
at two levels: for the country, and close up. Where two files draw one border a few steps apart, the sliver between goes
to a neighbor.

Writes src/lib/zones/data/zones.gz (for the server) and public/zones/<build>/*.bin (close up, by region). Needs numpy,
shapely 2.1 or later and pyshp.
"""
import collections, gzip, hashlib, io, json, math, pathlib, shutil, struct, subprocess, sys, time, zipfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
DATA, CLOSE = ROOT / "src/lib/zones/data", ROOT / "public/zones"
MAPS = "https://mapservices.weather.noaa.gov/static/rest/services/nws_reference_maps/nws_reference_map/MapServer"
FILES = "https://www.weather.gov/source/gis/Shapefiles"
# The service's layers: ours by letter, where their file lies, and what a zone is called in it.
LAYERS = {8: ("Z", "WSOM", "STATE_ZONE"), 2: ("C", "County", "FIPS"), 9: ("F", "WSOM", "STATE_ZONE"), 5: ("M", "WSOM", "ID"), 6: ("M", "WSOM", "ID")}
# As the hazard map's shapes are asked for (feeds/hazards.ts): what comes back is known by its corners.
CUT = "returnGeometry=true&maxAllowableOffset=0.01&geometryPrecision=2&outSR=4326&f=geojson"
FAR = dict(tolerance=0.05, scale=250, islands=0.5, off=1.4)  # `off`: no border is farther from the real one (km)
NEAR = dict(tolerance=0.0007, scale=10000, islands=0.02)
KM2 = 111.2**2
LATELY = 60  # as in lib/zones/format.ts
CHUNK = 28_000  # bytes, before they're compressed
STEP = 1e-6
started = time.time()


def say(*what):
    print(f"{time.time() - started:5.0f} s", *what, flush=True)


def get(url, tries=4):
    for i in range(tries):
        got = subprocess.run(["curl", "-sSfL", "-m", "300", url], capture_output=True)
        if got.returncode == 0:
            return got.stdout
        time.sleep(5 * (i + 1))
    raise SystemExit(f"{url}: {got.stderr.decode()}")


def features(layer, query):
    out = []
    while True:
        page = json.loads(get(f"{MAPS}/{layer}/query?where=1%3D1&orderByFields=objectid&resultOffset={len(out)}&resultRecordCount=500&{query}"))
        if "features" not in page:
            raise SystemExit(f"layer {layer}: {str(page)[:200]}")
        out += page["features"]
        if len(page["features"]) < 500:
            return out


def sources():
    """Which files the service's map is made of now ("z_16ap26"), by layer."""
    out = {}
    for layer in LAYERS:
        for wait in (10, 30, 60, 0):
            # Busy, it says so in an answer that looks like any other.
            rows = json.loads(get(f"{MAPS}/{layer}/query?where=1%3D1&outFields=idp_source&returnDistinctValues=true&returnGeometry=false&f=json")).get("features")
            if rows:
                break
            time.sleep(wait)
        else:
            raise SystemExit(f"layer {layer} doesn't say what it's made of")
        names = sorted({f["attributes"]["idp_source"] for f in rows})
        if len(names) != 1:
            raise SystemExit(f"layer {layer} is made of {names}: it's being changed, try again later")
        out[str(layer)] = names[0]
    return out


def ours():
    try:
        return json.loads((DATA / "sources.json").read_text())
    except FileNotFoundError:
        return None


def outline_key(g):
    """The corners of a cut outline, whatever ring or corner it begins with (lib/zones/match.ts does the same)."""
    polygons = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
    rings = sorted(";".join(sorted(f"{round(x * 100)},{round(y * 100)}" for x, y, *_ in r[:-1])) for p in polygons for r in p)
    return hashlib.sha1("|".join(rings).encode()).hexdigest()[:12]


def main():
    now = sources()
    say("the service's map is made of", now)
    if "--check" in sys.argv:
        others = [json.loads(pathlib.Path(p).read_text()) for p in sys.argv[sys.argv.index("--check") + 1 :]]
        sys.exit(0 if now in [ours(), *others] else 3)
    import numpy as np, shapefile, shapely
    from shapely.geometry import shape

    # ---- Read
    zones, office = {}, {}
    for layer, (letter, folder, field) in LAYERS.items():
        name = now[str(layer)]
        archive = zipfile.ZipFile(io.BytesIO(get(f"{FILES}/{folder}/{name}.zip")))
        part = {x.rsplit(".", 1)[1].lower(): io.BytesIO(archive.read(x)) for x in archive.namelist() if "." in x}
        reader = shapefile.Reader(shp=part["shp"], dbf=part["dbf"], shx=part["shx"])
        for s in reader.iterShapeRecords():
            code = str(s.record[field]).strip()
            if not code:
                raise SystemExit(f"{name} has a shape without a code: {list(s.record)}")
            zone = letter + (s.record["STATE"] if letter == "C" else "") + code
            zones.setdefault(zone, []).append(shape(s.shape.__geo_interface__))
            office.setdefault(zone, str(s.record["WFO" if letter == "M" else "CWA"])[:3])
    for k, parts in zones.items():
        g = shapely.make_valid(parts[0]) if len(parts) == 1 else shapely.union_all([shapely.make_valid(x) for x in parts])
        zones[k] = shapely.multipolygons([p for p in shapely.get_parts(shapely.get_parts(g)) if p.geom_type == "Polygon"])
    names = sorted(zones)
    say(len(names), "zones")

    # ---- One net of borders, and its cells
    steps = []
    for g in zones.values():
        for r in shapely.get_rings(shapely.get_parts(g)):
            c = np.round(shapely.get_coordinates(r) / STEP).astype(np.int64)
            a, b = c[:-1], c[1:]
            other = (a != b).any(1)
            a, b = a[other], b[other]
            back = ((a[:, 0] > b[:, 0]) | ((a[:, 0] == b[:, 0]) & (a[:, 1] > b[:, 1])))[:, None]
            steps.append(np.hstack([np.where(back, b, a), np.where(back, a, b)]))
    steps = shorter(np.unique(np.concatenate(steps), axis=0))
    net = shapely.unary_union(shapely.line_merge(shapely.multilinestrings(shapely.linestrings(steps.reshape(-1, 2, 2) * STEP))))
    cells, _, _, broken = shapely.polygonize_full(shapely.get_parts(net))
    if shapely.get_num_geometries(broken):
        raise SystemExit("the borders don't close")
    cells = shapely.get_parts(cells)
    say(len(cells), "cells and slivers")

    whole = np.array([zones[n] for n in names], object)
    shapely.prepare(whole)
    z, c = shapely.STRtree(shapely.point_on_surface(cells)).query(whole, predicate="contains")
    of = [[] for _ in cells]
    for i, k in zip(z, c):
        of[k].append(int(i))
    of = [tuple(sorted(x)) for x in of]
    of, cells = without_slivers(names, of, cells)
    if not shapely.coverage_is_valid(cells):
        raise SystemExit("cells overlap")
    # A zone's cells one after the other, so that many of them are said in a few numbers.
    order = sorted(range(len(cells)), key=lambda i: (sorted((names[z][0] != "Z", z) for z in of[i]), -cells[i].area))
    of, cells = [of[i] for i in order], cells[order]
    has = {n for x in of for n in x}
    if len(has) != len(names):
        raise SystemExit(f"without a cell: {[n for i, n in enumerate(names) if i not in has]}")
    say(len(cells), "cells")
    differ(names, of, cells, whole)

    # ---- Both levels. A cell has the same number in both.
    number = np.arange(len(cells))
    levels = []
    for level in (FAR, NEAR):
        n, o, g = without_islands(number, of, cells, level["islands"])
        # All one way around, so that the two cells of a line go along it in opposite directions.
        g = shapely.orient_polygons(shapely.coverage_simplify(np.array(g, object), NEAR["tolerance"]))
        arcs, rings = shared_arcs(g, NEAR["scale"])
        if level is FAR:
            left = shapely.get_coordinates(shapely.coverage_simplify(g, FAR["tolerance"]))
            left = set(map(tuple, np.round(left * NEAR["scale"]).astype(np.int64).tolist()))
            arcs, rings = fewer(arcs, rings, left)
        levels.append((n, o, arcs, rings))
        say(level, len(n), "cells", len(arcs), "lines", sum(map(len, arcs)), "corners")

    # ---- What the hazard map's service makes of each zone
    keys = collections.defaultdict(set)
    for layer, (letter, _, _) in LAYERS.items():
        for f in features(layer, f"outFields=*&{CUT}"):
            p = f["properties"]
            zone = letter + (p["id"] if letter == "M" else f"{p['state']}{p['fips']}" if letter == "C" else p["state_zone"])
            if f["geometry"] and zone in zones:
                keys[zone].add(outline_key(f["geometry"]))
    say(len(keys), "of them drawn by the service")

    # ---- Write
    DATA.mkdir(parents=True, exist_ok=True)
    n, o, arcs, rings = levels[1]
    files, chunk_of = [], {}
    for group in regions(names, office, whole, n, o, arcs, rings):
        data = shapes(names, group, n, o, arcs, rings, NEAR["scale"])
        for i in group:
            chunk_of[i] = len(files)
        files.append(data)
    n, o, arcs, rings = levels[0]
    far = shapes(names, range(len(names)), n, o, arcs, rings, FAR["scale"])
    boxes = [[round(float(v), 4) for v in b] for b in shapely.bounds(whole)]
    head = json.dumps({"sources": now, "names": names, "keys": [sorted(keys.get(x, ())) for x in names], "boxes": boxes, "chunkOf": [chunk_of[i] for i in range(len(names))]}, separators=(",", ":")).encode()
    # A file that's half there would take the zones off the map without anybody noticing.
    if (DATA / "zones.gz").exists():
        old = gzip.decompress((DATA / "zones.gz").read_bytes())
        before = json.loads(old[4 : 4 + struct.unpack(">I", old[:4])[0]])["names"]
        gone = sorted(set(before) - set(names))
        say(f"{len(set(names) - set(before))} zones are new, {len(gone)} no longer there: {' '.join(gone[:40])}")
        for letter in "ZCFM":
            had = sum(n[0] == letter for n in before)
            if sum(n[0] == letter for n in gone) > max(10, had * 0.1):
                raise SystemExit(f"more than a tenth of the zones {letter} would be gone: look at the files first")
    # The files' folder is named after everything there is, so what's under an address never changes.
    build = hashlib.sha1(b"".join([head, far, *files])).hexdigest()[:10]
    head = json.dumps({"build": build, **json.loads(head)}, separators=(",", ":")).encode()
    shutil.rmtree(CLOSE, ignore_errors=True)
    (CLOSE / build).mkdir(parents=True)
    for k, data in enumerate(files):
        (CLOSE / build / f"{k}.bin").write_bytes(data)
    packed = gzip.compress(struct.pack(">I", len(head)) + head + far, 9, mtime=0)
    (DATA / "zones.gz").write_bytes(packed)
    (DATA / "sources.json").write_text(json.dumps(now, indent=2) + "\n")
    sizes = [len(gzip.compress(x)) for x in files]
    say(f"server's file {len(packed) // 1000} KB; close up {len(files)} files, {sum(sizes) // 1000} KB compressed, the largest {max(sizes) // 1000} KB")


def shorter(steps, most=10_000):
    """Long straight stretches in pieces of a hundredth of a degree: a sliver along one can then be cut up."""
    import numpy as np

    n = np.maximum(1, np.ceil(np.abs(steps[:, 2:] - steps[:, :2]).max(1) / most)).astype(np.int64)
    which = np.repeat(np.arange(len(steps)), n)
    k = np.arange(len(which)) - np.repeat(np.cumsum(n) - n, n)
    a, d, m = steps[which, :2], (steps[:, 2:] - steps[:, :2])[which], n[which][:, None]
    return np.hstack([a + np.rint(d * k[:, None] / m).astype(np.int64), a + np.rint(d * (k + 1)[:, None] / m).astype(np.int64)])


def without_slivers(names, of, cells):
    """
    Thin leftovers between two files' borders go to the neighbor with the longest common border and the most zones in
    common. A long one lies beside several: it's cut into triangles first, or one zone would get a spur along the others.
    """
    import numpy as np, shapely

    def slivers(of, cells):
        area, width = size_of(cells)
        kinds = ["".join(sorted({names[z][0] for z in x})) for x in of]
        # Land that every file has, or water, is only a sliver when it's very thin; what one file has and another hasn't, sooner.
        sure = np.array([k in ("CFZ", "M") for k in kinds])
        return np.where(sure, (width < 0.04) | (area < 0.02), (width < 0.3) | (area < 0.1))

    gone = slivers(of, cells)
    long = gone & (shapely.length(cells) * 111.2 > 1.5)
    pieces, their, back = list(cells[~long]), [x for x, l in zip(of, long) if not l], list(gone[~long])
    for i in np.flatnonzero(long):
        cut = [t for t in shapely.get_parts(shapely.constrained_delaunay_triangles(cells[i])) if t.area > 0]
        pieces += cut
        their += [of[i]] * len(cut)
        back += [True] * len(cut)
    of, cells, gone = their, np.array(pieces, object), np.array(back)
    say(int(long.sum()), "long slivers cut up:", len(cells), "pieces")

    n = len(cells)
    ends, owner = [], []
    for i, cell in enumerate(cells):
        for r in shapely.get_rings(cell):
            c = np.round(shapely.get_coordinates(r) / STEP).astype(np.int64)
            a, b = c[:-1], c[1:]
            back = ((a[:, 0] > b[:, 0]) | ((a[:, 0] == b[:, 0]) & (a[:, 1] > b[:, 1])))[:, None]
            ends.append(np.hstack([np.where(back, b, a), np.where(back, a, b)]))
            owner.append(np.full(len(a), i))
    ends, owner = np.concatenate(ends), np.concatenate(owner)
    order = np.lexsort(ends.T)
    ends, owner = ends[order], owner[order]
    same = (ends[1:] == ends[:-1]).all(1)
    beside = [collections.Counter() for _ in range(n)]
    for p, q, e in zip(owner[:-1][same].tolist(), owner[1:][same].tolist(), ends[:-1][same].tolist()):
        far = ((e[2] - e[0]) ** 2 + (e[3] - e[1]) ** 2) ** 0.5
        beside[p][q] += far
        beside[q][p] += far

    # From the edges of what stays inward, a layer at a time.
    to = np.where(gone, -1, np.arange(n))
    open_ = [i for i in np.flatnonzero(gone).tolist()]
    while open_:
        given = {}
        for i in open_:
            near = collections.Counter()
            for j, far in beside[i].items():
                if to[j] >= 0:
                    near[int(to[j])] += far
            if near:
                mine = set(of[i])
                given[i] = max(sorted(near), key=lambda j: near[j] * (1 + 2 * len(mine & set(of[j])) / max(1, len(mine | set(of[j])))))
        if not given:
            break
        for i, j in given.items():
            to[i] = j
        open_ = [i for i in open_ if i not in given]
    # Small ones with nothing but each other around them, like an atoll's islets: one cell.
    left = set(open_)
    while left:
        group, todo = [], [left.pop()]
        while todo:
            i = todo.pop()
            group.append(i)
            for j in beside[i]:
                if j in left:
                    left.discard(j)
                    todo.append(j)
        area, _ = size_of(cells[group])
        lead = group[int(np.argmax(area))]
        for i in group:
            to[i] = lead
    groups = collections.defaultdict(list)
    for i in range(n):
        groups[int(to[i])].append(i)
    out, labels = [], []
    for r, g in sorted(groups.items()):
        # Nobody's: land and water of other countries, lakes, the open sea.
        if not of[r]:
            continue
        for part in shapely.get_parts(cells[g[0]] if len(g) == 1 else shapely.union_all(cells[g])):
            if gone[r] and size_of(np.array([part], object))[0][0] < 0.02:
                continue
            out.append(part)
            labels.append(of[r])
    return labels, np.array(out, object)


def size_of(cells):
    """Square kilometres, and about how wide."""
    import numpy as np, shapely

    area = shapely.area(cells) * np.cos(np.radians(shapely.get_y(shapely.centroid(cells)))) * KM2
    return area, 2 * area / (shapely.length(cells) * 111.2) * 1.15


def differ(names, of, cells, whole):
    """Says where a zone put together from cells is another than in the service's file by more than a sliver."""
    import numpy as np, shapely

    cells_of = collections.defaultdict(list)
    for i, x in enumerate(of):
        for k in x:
            cells_of[k].append(i)
    worst = []
    for k, i in cells_of.items():
        left = shapely.symmetric_difference(whole[k], shapely.union_all(cells[i])).buffer(-0.0015)
        if not left.is_empty:
            worst.append((round(float(left.area * np.cos(np.radians(left.centroid.y)) * KM2), 2), names[k]))
    worst.sort(reverse=True)
    say(len(worst), "zones differ by more than 300 m somewhere; the largest such pieces, in km2:", worst[:12])
    if worst and worst[0][0] > 3:
        raise SystemExit("that's more than slivers")


def without_islands(number, of, cells, below):
    """Islands smaller than `below` km2 go to the water around them, as long as each zone keeps its largest piece."""
    import numpy as np, shapely

    area, _ = size_of(cells)
    largest = {}
    for i, x in enumerate(of):
        for k in x:
            if k not in largest or area[i] > area[largest[k]]:
                largest[k] = i
    keep = set(largest.values())
    small = {i for i in range(len(cells)) if area[i] < below and i not in keep}
    tree = shapely.STRtree(cells)
    into = collections.defaultdict(list)
    for i in sorted(small):
        near = [j for j in tree.query(cells[i], predicate="intersects") if j not in small]
        if near:
            edge = shapely.boundary(cells[i])
            into[max(sorted(near), key=lambda j: shapely.length(shapely.intersection(edge, shapely.boundary(cells[j]))))].append(i)
    n, o, g = [], [], []
    for i in range(len(cells)):
        if i in small:
            continue
        cell = cells[i]
        if i in into:
            cell = shapely.union_all(cells[[i] + into[i]])
            if cell.geom_type != "Polygon":
                cell = max(cell.geoms, key=lambda x: x.area)
        n.append(int(number[i]))
        o.append(of[i])
        g.append(cell)
    return n, o, g


def shared_arcs(cells, scale):
    """The lines between two corners where borders meet, each once; and each cell's rings as numbers of lines (2n forward, 2n + 1 backward)."""
    import numpy as np, shapely

    rings, owner = [], []
    for i, cell in enumerate(cells):
        for r in shapely.get_rings(cell):
            c = np.round(shapely.get_coordinates(r) * scale).astype(np.int64)
            keep = np.ones(len(c), bool)
            keep[1:] = (c[1:] != c[:-1]).any(1)
            c = [(int(x), int(y)) for x, y in c[keep]]
            if len(c) >= 4:
                rings.append(c[:-1])
                owner.append(i)
    beside = collections.defaultdict(set)
    for c in rings:
        for j, p in enumerate(c):
            beside[p] |= {c[j - 1], c[(j + 1) % len(c)]}
    meet = {p for p, x in beside.items() if len(x) != 2}
    known, arcs = {}, []

    def arc(line):
        if line[0] == line[-1]:
            ring = line[:-1]
            m = ring.index(min(ring))
            ring = ring[m:] + ring[:m]
            ring.append(ring[0])
            back = ring[1] > ring[-2]
            line = ring[::-1] if back else ring
        else:
            back = line[0] > line[-1]
            line = line[::-1] if back else line
        line = tuple(line)
        if line not in known:
            known[line] = len(arcs)
            arcs.append(line)
        return known[line] * 2 + back

    out = [[] for _ in cells]
    for c, i in zip(rings, owner):
        at = [j for j, p in enumerate(c) if p in meet]
        if not at:
            out[i].append([arc(c + [c[0]])])
            continue
        out[i].append([arc([c[(a + k) % len(c)] for k in range(((b - a) % len(c) or len(c)) + 1)]) for a, b in zip(at, at[1:] + at[:1])])
    return arcs, out


def fewer(arcs, rings, left):
    """Each line with only the corners in `left`, and as many more as it takes to stay within FAR["off"] of all it had; and the rings without lines that came down to nothing."""
    out, gone = [], set()
    for k, line in enumerate(arcs):
        squeeze = math.cos(math.radians(line[0][1] / NEAR["scale"])) if line else 1
        p = [(x / NEAR["scale"] * squeeze * 111.2, y / NEAR["scale"] * 111.2) for x, y in line]
        keep = [i for i, c in enumerate(line) if c in left or i in (0, len(line) - 1)]
        if line[0] == line[-1] and len(keep) < 4:
            # A ring: the corner farthest from its first, and the one farthest from the line between.
            far = max(range(len(p)), key=lambda i: math.dist(p[0], p[i]))
            keep = sorted({*keep, far, max(range(len(p)), key=lambda i: away(p[i], p[0], p[far]))})
        todo, sure = list(zip(keep, keep[1:])), set(keep)
        while todo:
            a, b = todo.pop()
            if b - a < 2:
                continue
            i = max(range(a + 1, b), key=lambda i: away(p[i], p[a], p[b]))
            if away(p[i], p[a], p[b]) > FAR["off"]:
                sure.add(i)
                todo += [(a, i), (i, b)]
        q = [tuple(round(v / NEAR["scale"] * FAR["scale"]) for v in line[i]) for i in sorted(sure)]
        q = [c for i, c in enumerate(q) if not i or c != q[i - 1]]
        if len(q) < 2:
            gone.add(k)
        out.append(tuple(q))
    return out, [[r for r in ([a for a in ring if a >> 1 not in gone] for ring in cell) if r] for cell in rings]


def away(p, a, b):
    """How far a corner is from the straight stretch between two others."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    long = dx * dx + dy * dy
    f = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / long)) if long else 0
    return math.hypot(p[0] - a[0] - f * dx, p[1] - a[1] - f * dy)


def shapes(names, wanted, number, of, arcs, rings, scale):
    """Some zones with their cells and lines, as lib/zones/format.ts reads them."""
    wanted = sorted(wanted)
    want = set(wanted)
    cells = [i for i in range(len(of)) if want & set(of[i]) and rings[i]]
    walk = walked({a >> 1 for i in cells for r in rings[i] for a in r}, arcs)
    place = {a: (k, back) for k, (a, back) in enumerate(walk)}
    out = bytearray()

    def count(n):
        while n > 127:
            out.append(n % 128 | 128)
            n //= 128
        out.append(n)

    def step(n):
        count(2 * n if n >= 0 else -2 * n - 1)

    count(scale)
    count(len(walk))
    x = y = 0
    across, up = [], []
    for a, back in walk:
        line = arcs[a][::-1] if back else arcs[a]
        on = line[0] == (x, y)
        count(len(line) * 2 + on)
        for p in line[on:]:
            across.append(p[0] - x)
            up.append(p[1] - y)
            x, y = p
    for n in across + up:
        step(n)
    count(len(cells))
    last = at = 0
    for i in cells:
        # Runs of numbers: here always one, of one cell.
        count(1)
        step(number[i] - last)
        count(1)
        last = number[i]
    # Which cell goes along each line forward, and which backward (0: none), by how lately each was named.
    sides, more = [[0, 0] for _ in walk], []
    for c, i in enumerate(cells):
        for a in (a for r in rings[i] for a in r):
            k, back = place[a >> 1]
            side = (a & 1) ^ back
            if sides[k][side]:
                more.append((k * 2 + side, c + 1))
            else:
                sides[k][side] = c + 1
    lately = []
    for c in (c for pair in sides for c in pair):
        if c in lately[:LATELY]:
            count(lately.index(c) + 1)
            lately.remove(c)
        else:
            count(0)
            step(c - (lately[0] if lately else 0))
        lately.insert(0, c)
        del lately[LATELY:]
    count(len(more))
    for a, c in more:
        count(a)
        count(c)
    cells_of = collections.defaultdict(list)
    for k, i in enumerate(cells):
        for z in of[i]:
            if z in want:
                cells_of[z].append(k)
    count(len(wanted))
    last = at = 0
    for z in wanted:
        count(z - last)
        last = z
        count(len(cells_of[z]))
        for k in cells_of[z]:
            step(k - at)
            at = k
    return bytes(out)


def walked(lines, arcs):
    """The lines in an order in which most begin where the one before ended; and whether each is gone along backward."""
    at = collections.defaultdict(list)
    for a in sorted(lines):
        at[arcs[a][0]].append(a)
        if arcs[a][-1] != arcs[a][0]:
            at[arcs[a][-1]].append(a)
    left, out = set(lines), []
    for start in sorted(lines, key=lambda a: arcs[a][0]):
        while start in left:
            here = arcs[start][0]
            while True:
                near = [a for a in at[here] if a in left]
                if not near:
                    break
                a = max(near, key=lambda a: (len(arcs[a]), -a))
                left.discard(a)
                back = arcs[a][0] != here
                out.append((a, back))
                here = arcs[a][0] if back else arcs[a][-1]
    return out


def regions(names, office, whole, number, of, arcs, rings):
    """Zones of one forecast office together, halved until each file is small."""
    import shapely

    corners = [sum(len(arcs[a >> 1]) for r in x for a in r) * 2.3 for x in rings]
    cells_of = collections.defaultdict(list)
    for i, x in enumerate(of):
        for z in x:
            cells_of[z].append(i)
    weigh = lambda group: sum(corners[i] for i in {i for z in group for i in cells_of[z]}) * 0.55
    middle = shapely.get_coordinates(shapely.centroid(whole))

    def cut(group):
        if weigh(group) <= CHUNK or len(group) < 2:
            return [group]
        spread = [max(middle[z][s] for z in group) - min(middle[z][s] for z in group) for s in (0, 1)]
        side = 0 if spread[0] >= spread[1] else 1
        group = sorted(group, key=lambda z: (middle[z][side], z))
        half = len(group) // 2
        return cut(group[:half]) + cut(group[half:])

    by = collections.defaultdict(list)
    for z, name in enumerate(names):
        by[office[name]].append(z)
    return [g for _, group in sorted(by.items()) for g in cut(group)]


main()
