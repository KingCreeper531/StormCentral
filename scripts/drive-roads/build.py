"""The roads for the weather along a drive, from Overture Maps (made from OpenStreetMap, ODbL): python3 build.py <empty folder>

Reads the newest release's road segments that touch the 48 states from AWS (some 10 GB), keeps motorways down to secondary
roads that cars may use, cuts them at junctions, fills in missing speeds with the middle one of like roads (same kind and
state, as many junctions around) and leaves flat arrays in ./flat for pack.mjs. About 7 minutes on 4 cores; 3 GB of disk.
Needs pyarrow, numpy, shapely and pyshp. State outlines, on land and with their waters: Census Bureau.
"""

import collections
import glob
import json
import os
import pickle
import re
import subprocess
import sys
import time
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.fs as fs
import pyarrow.parquet as pq
import shapefile
import shapely
from shapely.geometry import shape

BUCKET = "overturemaps-us-west-2"
HOST = f"https://{BUCKET}.s3.amazonaws.com/"
WEST, SOUTH, EAST, NORTH = -125, 24.3, -66.8, 49.5
CENSUS = "https://www2.census.gov/geo/tiger/"
LAND = "cb_2025_us_state_5m"
WATERS = "tl_2025_us_state"
OUTSIDE = ("AK", "HI", "PR", "VI", "GU", "MP", "AS")

READ = ["motorway", "trunk", "primary", "secondary", "tertiary"]
KEPT = READ[:4]
CLASS = {name: i for i, name in enumerate(READ)}
MPH = 1.609344

# How sure it is that a road marked as under construction is there: `opened` decides about the two in the middle.
SURE, NUMBERED, RAMP, UNBUILT = range(4)
PIECE = np.dtype(
    [
        ("a", "u8"),  # the connectors at its two ends
        ("b", "u8"),
        ("l", "f4"),  # metres
        ("cl", "u1"),
        ("link", "u1"),
        ("vf", "f4"),  # km/h there and back: 0 not known, -1 not that way
        ("vb", "f4"),
        ("j", "u2"),  # connectors passed, with the one at its end
        ("rk", "u1"),  # what kind of number the road has: 0 an Interstate's, 9 none
        ("doubt", "u1"),
    ]
)


# ── 1. Which parts of the release touch the 48 states ────────────────────────────


def storage() -> fs.S3FileSystem:
    more = {}
    if os.environ.get("HTTPS_PROXY"):
        more["proxy_options"] = os.environ["HTTPS_PROXY"]
    if os.environ.get("SSL_CERT_FILE"):
        more["tls_ca_file_path"] = os.environ["SSL_CERT_FILE"]
    return fs.S3FileSystem(anonymous=True, region="us-west-2", **more)


def listed(query: str) -> str:
    return urllib.request.urlopen(f"{HOST}?list-type=2&max-keys=1000&{query}", timeout=60).read().decode()


def index():
    release = sorted(set(re.findall(r"release/([^/<]+)/", listed("prefix=release/&delimiter=/"))))[-1]
    os.makedirs("flat", exist_ok=True)
    with open("flat/release.json", "w") as f:
        json.dump({"release": release}, f)
    print("release", release)
    keys = re.findall("<Key>([^<]*parquet)<", listed(f"prefix=release/{release}/theme=transportation/type=segment/"))
    assert len(keys) > 50, "the release's list of files looks different"
    store = storage()

    def groups(key: str) -> list[tuple[str, int]]:
        meta = pq.ParquetFile(store.open_input_file(f"{BUCKET}/{key}")).metadata
        column = {meta.schema.column(i).path: i for i in range(meta.num_columns)}
        out = []
        for g in range(meta.num_row_groups):
            row_group = meta.row_group(g)
            of = lambda name: row_group.column(column[f"bbox.{name}"]).statistics
            if of("xmin").min < EAST and of("xmax").max > WEST and of("ymin").min < NORTH and of("ymax").max > SOUTH:
                out.append((key, g))
        return out

    with ThreadPoolExecutor(16) as pool:
        wanted = [x for some in pool.map(groups, keys) for x in some]
    with open("groups.json", "w") as f:
        json.dump(wanted, f)
    print(len(keys), "files,", len(wanted), "row groups touch the 48 states")


# ── 2. Their roads ───────────────────────────────────────────────────────────────

COLUMNS = ["id", "class", "subclass", "connectors", "road_flags", "access_restrictions", "speed_limits", "routes", "geometry", "prohibited_transitions", "bbox"]
GROUPS_AT_ONCE = 16
TRIES = 4


def get():
    by_file = collections.defaultdict(list)
    with open("groups.json") as f:
        for key, group in json.load(f):
            by_file[key].append(group)
    os.makedirs("raw", exist_ok=True)
    jobs = [(key, groups[i : i + GROUPS_AT_ONCE]) for key, groups in by_file.items() for i in range(0, len(groups), GROUPS_AT_ONCE)]
    store = storage()

    def read(key: str, groups: list[int]) -> pa.Table:
        file = pq.ParquetFile(store.open_input_file(f"{BUCKET}/{key}"), pre_buffer=True)
        parts = []
        for g in groups:
            part = file.read_row_group(g, columns=COLUMNS, use_threads=False)
            parts.append(part.filter(pc.is_in(part["class"], pa.array(READ))))
        return pa.concat_tables(parts)

    def one(job) -> int:
        key, groups = job
        out = f"raw/{key[-40:].split('-')[0]}_{os.path.basename(key)[:10]}_{groups[0]}.arrow"
        if os.path.exists(out):
            return 0
        for tried in range(1, TRIES + 1):
            try:
                table = read(key, groups)
                break
            except Exception:
                if tried == TRIES:
                    raise
                time.sleep(2)
        with pa.OSFile(f"{out}.t", "wb") as f, pa.ipc.new_file(f, table.schema, options=pa.ipc.IpcWriteOptions(compression="zstd")) as writer:
            writer.write_table(table)
        os.rename(f"{out}.t", out)
        return len(table)

    with ThreadPoolExecutor(8) as pool:
        got = list(pool.map(one, jobs))
    print(len(jobs), "files,", sum(got), "roads")


# ── 3. Cut at junctions, with what cars may do on them ───────────────────────────

CAR = {"motor_vehicle", "car", "vehicle"}
# Routes beside a road's own: signs for sightseers and planners.
OTHER_ROUTES = ("Historic", "Business", "Scenic", "auto_trail", "NHS", "ADHS", "NHT", "bicycle", "BYPASSX")
# A rule for less of a segment than this isn't the road's.
MOST_OF_IT = 0.3


def number_of(connector: str) -> int:
    return int(connector.replace("-", "")[:16], 16)


def lengths(line: np.ndarray) -> np.ndarray:
    """From corner to corner, in metres."""
    lat = np.radians(line[:, 1])
    dx = np.diff(np.radians(line[:, 0])) * np.cos((lat[1:] + lat[:-1]) / 2)
    return 6371008.8 * np.hypot(dx, np.diff(lat))


def share(between) -> float:
    return 1.0 if not between else between[1] - between[0]


def restrictions(road) -> list:
    return road["access_restrictions"] or []


def under_construction(road) -> bool:
    return any("is_under_construction" in flag["values"] for flag in road["road_flags"] or [])


def abandoned(road) -> bool:
    return any("is_abandoned" in flag["values"] for flag in road["road_flags"] or [])


def for_trucks(road) -> bool:
    return any(a["access_type"] == "designated" and "hgv" in ((a["when"] or {}).get("mode") or ()) for a in restrictions(road))


def turning_lane(road) -> bool:
    """Whether a "denied" without any reason is only the lane in the middle for turning left, which the map data seems to
    put down to the whole road: US 50, CA 99 and US 69 were cut by that. So it is on a highway for both directions with a
    number, speed limits or trucks. Not on one of two carriageways: that's how the Key Bridge is marked, and lanes for one
    half of the day."""
    if road["class"] not in ("trunk", "primary") or under_construction(road) or route(road) is None:
        return False
    if any(a["access_type"] == "denied" and (a["when"] or {}).get("heading") for a in restrictions(road)):
        return False
    return for_trucks(road) or bool(road["speed_limits"])


def allowed(road) -> tuple[bool, bool, str, bool]:
    """Whether cars may drive it there and back, when it's closed by the season, and whether it would count as closed if it weren't for `turning_lane`."""
    there = back = True
    season = ""
    signed = False
    lane = None
    ignored = False
    for a in restrictions(road):
        when = a["when"] or {}
        modes = when.get("mode")
        kind = a["access_type"]
        if kind == "denied" and not any(when.values()):
            if lane is None:
                lane = turning_lane(road)
            if lane:
                ignored = ignored or share(a["between"]) >= MOST_OF_IT
                continue
        if not (modes is None or CAR & set(modes)) or when.get("vehicle") or share(a["between"]) < MOST_OF_IT:
            continue
        if kind == "denied":
            if when.get("using") or when.get("recognized"):
                continue
            heading = when.get("heading")
            if when.get("during"):
                if heading is None:
                    season = when["during"]
                continue
            if heading != "backward":
                there = False
            if heading != "forward":
                back = False
        elif kind in ("allowed", "designated") and modes and not any(when.get(k) for k in ("using", "recognized", "during")):
            signed = True
    if signed and not (there or back):
        there = back = True
    return there, back, season, ignored


def speeds(road) -> list[float]:
    """The posted speed there and back (km/h), 0 where it isn't known."""
    hours = [0.0, 0.0]
    known = [0.0, 0.0]
    for limit in road["speed_limits"] or []:
        when = limit["when"] or {}
        most = limit["max_speed"]
        modes = when.get("mode")
        if not most or any(when.get(k) for k in ("vehicle", "during", "using")) or (modes and not CAR & set(modes)):
            continue
        kmh = most["value"] * (MPH if most["unit"] == "mph" else 1)
        part = share(limit["between"])
        for way, other in ((0, "backward"), (1, "forward")):
            if when.get("heading") != other:
                hours[way] += part / kmh
                known[way] += part
    return [known[way] / hours[way] if known[way] > MOST_OF_IT else 0.0 for way in (0, 1)]


def route(road) -> tuple[int, str] | None:
    """The road's number, "US 50", with its rank: an Interstate's first, then a US highway's, a state's and a county's."""
    best = None
    for r in road["routes"] or []:
        network = r["network"] or ""
        ref = r["ref"]
        if not ref or not network.startswith("US:") or any(other in network for other in OTHER_ROUTES):
            continue
        parts = network.split(":")
        if parts[1] == "I" and len(parts) == 2:
            rank = 0
        elif parts[1] == "US":
            rank = 1
        elif len(parts) == 2:
            rank = 2
        elif len(parts) == 3 and parts[2] in ("FM", "RM", "Loop", "Spur", "primary", "secondary"):
            rank = 3
        else:
            rank = 4
        key = (rank, len(ref), f"{parts[1]} {ref}")
        if best is None or key < best:
            best = key
    return best and (best[0], best[2])


def doubt(road) -> int:
    """Under construction is what the data says of a road that isn't there yet and of I 35 while it gets a new lane.
    Trucks are only sent over what's there."""
    number = route(road)
    if not under_construction(road) or (number and for_trucks(road)):
        return SURE
    if road["subclass"] == "link":
        return RAMP
    return NUMBERED if number else UNBUILT


def corners_of(road) -> np.ndarray | None:
    wkb = road["geometry"]
    is_line = wkb[0] == 1 and wkb[1] == 2
    return np.frombuffer(wkb, "<f8", offset=9).reshape(-1, 2) if is_line else None


def kept_roads(file: str) -> pa.Table:
    table = pa.ipc.open_file(file).read_all()
    return table.filter(pc.is_in(table["class"], pa.array(KEPT)))


def connectors_in(file: str) -> np.ndarray:
    connectors = pc.list_flatten(kept_roads(file)["connectors"]).combine_chunks()
    names = connectors.field("connector_id").to_pylist()
    return np.fromiter((number_of(name) for name in names), np.uint64, len(names))


def cut(file: str) -> tuple[int, collections.Counter]:
    """Writes a file's pieces: each road cut where another one of ours joins it. Says how many, and the kilometres `turning_lane` opened, by road and place."""
    shared = np.load("shared.npy", mmap_mode="r")
    pieces, lines, numbers, seasons = [], [], [], []
    lanes = collections.Counter()
    for road in kept_roads(file).to_pylist():
        there, back, season, ignored = allowed(road)
        sure = doubt(road)
        line = corners_of(road)
        if not (there or back) or abandoned(road) or sure == UNBUILT or line is None:
            continue
        so_far = np.concatenate([[0], np.cumsum(lengths(line))])
        total = so_far[-1]
        if total <= 0:
            continue
        ids = np.array([number_of(c["connector_id"]) for c in road["connectors"]], np.uint64)
        at = np.array([c["at"] for c in road["connectors"]]) * total
        i = np.searchsorted(shared, ids)
        junction = (i < len(shared)) & (shared[np.minimum(i, len(shared) - 1)] == ids)
        junction[0] = junction[-1] = True
        cuts = np.nonzero(junction)[0]
        speed = speeds(road)
        rank, number = route(road) or (9, "")
        if ignored:
            lon, lat = line[len(line) // 2]
            lanes[f"{number} near {lat:.0f}, {lon:.0f}"] += total / 1000

        def point(metres):
            return [np.interp(metres, so_far, line[:, 0]), np.interp(metres, so_far, line[:, 1])]

        for a, b in zip(cuts[:-1], cuts[1:]):
            if ids[a] == ids[b]:
                continue
            length = at[b] - at[a]
            if length <= 0:
                length = max(length, 0.1)
            between = (so_far > at[a] + 0.01) & (so_far < at[b] - 0.01)
            corners = np.vstack([point(at[a]), line[between], point(at[b])])
            pieces.append((ids[a], ids[b], length, CLASS[road["class"]], road["subclass"] == "link", speed[0] if there else -1, speed[1] if back else -1, b - a, rank, sure))
            lines.append(corners.astype(np.float32))
            numbers.append(number)
            seasons.append(season)
    if not pieces:
        return 0, lanes
    out = "ext/" + os.path.basename(file).removesuffix(".arrow")
    np.savez(f"{out}.npz", pieces=np.array(pieces, PIECE), corners=np.array([len(x) for x in lines], np.uint32), lines=np.concatenate(lines))
    with open(f"{out}.pkl", "wb") as f:
        pickle.dump((numbers, seasons), f)
    return len(pieces), lanes


def extract():
    os.makedirs("ext", exist_ok=True)
    for old in os.listdir("ext"):
        os.remove(f"ext/{old}")
    files = sorted(glob.glob("raw/*.arrow"))
    with Pool(4) as pool:
        connectors, times = np.unique(np.concatenate(pool.map(connectors_in, files, chunksize=1)), return_counts=True)
        np.save("shared.npy", connectors[times > 1])
        print(len(connectors), "connectors,", (times > 1).sum(), "junctions")
        done = pool.map(cut, files, chunksize=1)
    print(sum(pieces for pieces, _ in done), "pieces")
    # To be read: a highway really closed by a slide could be among them, where a mapper wrote no reason.
    lanes = sum((lanes for _, lanes in done), collections.Counter())
    print(f"marked closed without a reason, taken for a turning lane: {sum(lanes.values()):.0f} km;", ", ".join(f"{name} ({km:.1f})" for name, km in lanes.most_common()))


# ── 4. All in one, and which state each is in ────────────────────────────────────


def census(path: str, name: str) -> dict:
    urllib.request.urlretrieve(f"{CENSUS}{path}{name}.zip", f"{name}.zip")
    with zipfile.ZipFile(f"{name}.zip") as z:
        z.extractall("states")
    file = shapefile.Reader(f"states/{name}")
    return {r["STUSPS"]: shape(s.__geo_interface__) for r, s in zip(file.records(), file.shapes()) if r["STUSPS"] not in OUTSIDE}


def join():
    pieces, counts, lines, numbers, seasons = [], [], [], [], []
    for file in sorted(glob.glob("ext/*.npz")):
        got = np.load(file)
        pieces.append(got["pieces"])
        counts.append(got["corners"])
        lines.append(got["lines"])
        with open(file.removesuffix(".npz") + ".pkl", "rb") as f:
            some_numbers, some_seasons = pickle.load(f)
        numbers += some_numbers
        seasons += some_seasons
    pieces, counts, lines = np.concatenate(pieces), np.concatenate(counts), np.concatenate(lines)
    starts = np.concatenate([[0], np.cumsum(counts.astype(np.int64))])
    middle = lines[(starts[:-1] + starts[1:]) // 2].astype(float)
    x, y = middle[:, 0], middle[:, 1]

    land = census("GENZ2025/shp/", LAND)
    # With their waters: by the coast alone every bridge that goes more than 3 km from land was left out, and with it the road to Key West.
    waters = {name: shapely.simplify(area, 0.0005) for name, area in census("TIGER2025/STATE/", WATERS).items()}
    country = shapely.union_all([shapely.union_all(list(land.values())).buffer(0.03)] + [waters[name] for name in land])
    shapely.prepare(country)
    inside = shapely.contains_xy(country, x, y)
    state = np.full(len(pieces), 255, np.uint8)
    for k, (name, area) in enumerate(land.items()):
        area = shapely.union_all([area.buffer(0.02), waters[name]])
        shapely.prepare(area)
        west, south, east, north = area.bounds
        near = np.nonzero(inside & (state == 255) & (x >= west) & (x <= east) & (y >= south) & (y <= north))[0]
        state[near[shapely.contains_xy(area, x[near], y[near])]] = k
    np.savez("all.npz", pieces=pieces, starts=starts, lines=lines, inside=inside, state=state)
    with open("all.pkl", "wb") as f:
        pickle.dump((np.array(numbers, object), np.array(seasons, object), list(land)), f)
    print(len(land), "states with DC,", inside.sum(), "of", len(pieces), "pieces in them")


# ── 5. Speeds for all, and the arrays for pack.mjs ───────────────────────────────


def joined(a: np.ndarray, b: np.ndarray, nodes: int) -> list[int]:
    """Which edges hang together: a number for each."""
    above = np.arange(nodes)

    def top(x):
        while above[x] != x:
            above[x] = above[above[x]]
            x = above[x]
        return x

    for x, y in zip(a, b):
        above[top(x)] = top(y)
    return [top(x) for x in a]


def opened(pieces: np.ndarray, numbers: np.ndarray) -> np.ndarray:
    """Which are driven on. Of the roads under construction that's a stretch of a numbered road that joins two ends of the
    same road, which would stop dead without it, and then the ramps between roads that are open."""
    _, ends = np.unique(np.concatenate([pieces["a"], pieces["b"]]), return_inverse=True)
    a, b = ends[: len(pieces)], ends[len(pieces) :]
    nodes = ends.max() + 1
    on = pieces["doubt"] == SURE
    there, back = pieces["vf"] >= 0, pieces["vb"] >= 0

    def count(which, end):
        return np.bincount(end[which], minlength=nodes)

    def parts(which):
        found = collections.defaultdict(list)
        for group, k in zip(joined(a[which], b[which], nodes), which):
            found[group].append(k)
        return found.values()

    ways_out = count(on & there, a) + count(on & back, b)
    ways_in = count(on & there, b) + count(on & back, a)
    stops = ((ways_out == 0) != (ways_in == 0)) | (count(on, a) + count(on, b) == 1)
    stopping = collections.defaultdict(set)
    for k in np.nonzero(on & (pieces["link"] == 0) & (numbers != "") & (stops[a] | stops[b]))[0]:
        for node in (a[k], b[k]):
            if stops[node]:
                stopping[node].add(numbers[k])
    waiting = np.nonzero(pieces["doubt"] == NUMBERED)[0]
    for number in sorted(set(numbers[waiting])):
        for part in parts(waiting[numbers[waiting] == number]):
            if len({node for k in part for node in (a[k], b[k]) if number in stopping.get(node, ())}) > 1:
                on[part] = True
                print("open under construction:", number, round(pieces["l"][part].sum() / 1000, 1), "km")
    has_road = count(on, a) + count(on, b) > 0
    for part in parts(np.nonzero(pieces["doubt"] == RAMP)[0]):
        if len({node for k in part for node in (a[k], b[k]) if has_road[node]}) > 1:
            on[part] = True
    in_doubt = pieces["doubt"] > SURE
    print("under construction, open:", (on & in_doubt).sum(), "of", in_doubt.sum(), "pieces")
    return on


def middle_one(values: np.ndarray, weights: np.ndarray) -> float:
    order = np.argsort(values)
    so_far = np.cumsum(weights[order])
    return float(values[order][np.searchsorted(so_far, so_far[-1] / 2)])


def usual_speeds(pieces, km, state, states, posted, known, crowd) -> np.ndarray:
    """For each piece the middle speed of like ones: of its state where that has enough of them, otherwise of the country."""

    def like(cl, link, level):
        return (pieces["cl"] == cl) & (pieces["link"] == link) & (crowd == level)

    kinds = [(cl, link, level) for cl in range(len(KEPT)) for link in (0, 1) for level in range(5)]
    country = {}
    for kind in kinds:
        some = known & like(*kind)
        if some.sum() > 50:
            country[kind] = middle_one(posted[some], km[some])
    out = np.zeros(len(pieces), "f4")
    for kind in kinds:
        cl, link, level = kind
        these = like(*kind)
        out[these] = country.get(kind, country.get((cl, 0, level), 60) * (0.6 if link else 1))
        if link:
            continue
        for k in range(len(states)):
            here = these & (state == k)
            some = here & known
            if km[some].sum() > 60:
                out[here] = middle_one(posted[some], km[some])
    return out


def flat():
    got = np.load("all.npz")
    with open("all.pkl", "rb") as f:
        numbers, seasons, states = pickle.load(f)
    pieces, starts, lines = got["pieces"], got["starts"], got["lines"]
    i = np.nonzero(got["inside"])[0]
    i = i[opened(pieces[i], numbers[i])]
    pieces, state, numbers = pieces[i], got["state"][i], numbers[i]
    begin, end = starts[i], starts[i + 1]
    km = pieces["l"] / 1000

    # Connectors per km in the square of 0.02 degrees around a piece's middle: a town's streets are slower.
    middle = lines[(begin + end) // 2]
    square = (np.floor((middle[:, 1] - 20) / 0.02) * 4000 + np.floor((middle[:, 0] + 130) / 0.02)).astype(np.int64)
    _, place = np.unique(square, return_inverse=True)
    crowded = (np.bincount(place, pieces["j"]) / np.maximum(np.bincount(place, km), 0.3))[place]
    crowd = np.digitize(crowded, [3, 6, 10, 15])

    there, back = pieces["vf"], pieces["vb"]
    posted = np.maximum(np.maximum(there, back), 0)
    known = (posted > 15) & (posted < 140)
    usual = usual_speeds(pieces, km, state, states, posted, known, crowd)

    def driven(own, other):
        guess = np.where(other > 15, np.minimum(other, 140), usual)
        return np.where(own < 0, 0, np.where((own > 15) & (own < 140), own, guess))

    _, nodes = np.unique(np.concatenate([pieces["a"], pieces["b"]]), return_inverse=True)
    names, number = np.unique(numbers.astype(str), return_inverse=True)
    counts = end - begin
    new_starts = np.concatenate([[0], np.cumsum(counts)])
    which = np.repeat(begin - new_starts[:-1], counts) + np.arange(new_starts[-1])

    def write(name, values, kind):
        np.asarray(values, kind).tofile(f"flat/{name}")

    write("a", nodes[: len(pieces)], "i4")
    write("b", nodes[len(pieces) :], "i4")
    write("l", pieces["l"], "f4")
    write("cl", pieces["cl"], "u1")
    write("vf", driven(there, back), "f4")
    write("vb", driven(back, there), "f4")
    write("j", pieces["j"], "u2")
    write("ref", number, "i4")
    write("goff", new_starts, "i4")
    write("g", lines[which], "f4")
    with open("flat/meta.json", "w") as f:
        json.dump({"refs": names.tolist(), "n": int(nodes.max()) + 1, "m": len(pieces)}, f)
    print(len(pieces), "pieces,", int(nodes.max()) + 1, "nodes")


STEPS = (index, get, extract, join, flat)

if __name__ == "__main__":
    me = os.path.abspath(__file__)
    os.chdir(sys.argv[1])
    if len(sys.argv) > 2:
        next(step for step in STEPS if step.__name__ == sys.argv[2])()
    else:
        # Each in a process of its own: what reads from AWS leaves threads behind, and forking beside those hangs.
        for step in STEPS:
            print("==", step.__name__, flush=True)
            subprocess.run([sys.executable, me, ".", step.__name__], check=True)
