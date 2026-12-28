"""Writes the exits of the interstates and their miles, for Radar's map:

  public/names/1/exits/<west>_<south>.json   exit numbers in squares of 5 degrees; src/lib/map/exit-squares.json lists them
  public/names/1/miles/<state>.json          the interstates' course with the mile at each point, where that is sure; mile-states.json lists the states,
                                             road-states.json which states each road runs through

pip install numpy scipy pyarrow && python scripts/make-exits.py <work folder>

The exits are OpenStreetMap's motorway junctions, taken from Overture Maps (ODbL). The roads and states are the Census
Bureau's (public domain). Nobody gives the mile markers themselves away for the whole country, so they come from the
exits: most states number an exit by the mile it is at. Some count them in a row, and nothing in the data says which.
It shows: along the road, the number grows by one with every mile, or it doesn't. `miles` keeps only what agrees.
A new file gets a new folder ("names/2"): browsers keep one for a year.
"""

import collections
import heapq
import json
import math
import pathlib
import re
import sys

import numpy as np
from scipy.spatial import cKDTree

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE))
from places import overture  # noqa: E402
from shapes import shapes  # noqa: E402

ROADS = "https://www2.census.gov/geo/tiger/TIGER2024/PRIMARYROADS/tl_2024_us_primaryroads.zip"
STATES = "https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_500k.zip"
OUT = HERE.parent / "public/names/1"
MILE = 1609.344
SQUARE = 5
# They count, or counted until lately, their exits in a row: here the whole road has to agree, not only a part.
IN_A_ROW = {"CT", "DE", "NH", "NY", "VT"}

# Its signs, and its exits' numbers, are in kilometers: no miles.
NO_MILES = {("AZ", "19")}
# Roads whose numbers in the data can't be trusted: neither exits nor miles, until somebody has seen today's signs.
# Texas is giving Interstate 27 new numbers (530 to 653), and reports up to 2019 have the old ones (up to 114).
DISTRUSTED = {("TX", name) for name in ("27", "27N", "27S", "27E", "27W")}


def metres(points, lat):
    return np.column_stack([points[:, 0] * math.cos(math.radians(lat)), points[:, 1]]) * 111_195


def on_globe(points):
    x, y = np.radians(points[:, 0]), np.radians(points[:, 1])
    return np.column_stack([np.cos(y) * np.cos(x), np.cos(y) * np.sin(x), np.sin(y)]) * 6_371_000


def interstate(row):
    found = re.fullmatch(r"I- (H-\d|\d+ ?[EWNS]?)", row["FULLNAME"])
    return found[1].replace(" ", "") if found and row["RTTYP"] == "I" else None


def state_of(points, states):
    out = np.full(len(points), "", dtype="U2")
    for code, rings, low, high in states:
        todo = np.flatnonzero((out == "") & (points >= low).all(1) & (points <= high).all(1))
        x, y = points[todo].T
        within = np.zeros(len(todo), bool)
        for ring in rings if len(todo) else ():
            for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
                crosses = (y1 > y) != (y2 > y)
                if crosses.any():
                    within[crosses] ^= x[crosses] < (x2 - x1) * (y[crosses] - y1) / (y2 - y1) + x1
        out[todo[within]] = code
    return out


def states_of(points, states, cell=0.02):
    """The state of every point. Most lie in a cell whose four corners are in one state, and need no look of their own."""
    cells = np.floor(points / cell).astype(int)
    some = np.unique(cells, axis=0)
    corners = np.unique(np.concatenate([some + [a, b] for a in (0, 1) for b in (0, 1)]), axis=0)
    at = dict(zip(map(tuple, corners), state_of(corners * cell, states)))
    whole = {}
    for x, y in some:
        found = {at[x + a, y + b] for a in (0, 1) for b in (0, 1)}
        whole[x, y] = found.pop() if len(found) == 1 else ""
    out = np.array([whole[x, y] for x, y in cells], dtype="U2")
    open_ = np.flatnonzero(out == "")
    out[open_] = state_of(points[open_], states)
    return out


def junctions(work):
    """[lon, lat, number as on the sign] of every junction with one."""

    def look(block):
        names = list(block.columns)
        has = block.range("class")
        if has and not has[0] <= "motorway_junction" <= has[1]:
            return []
        block.fetch(names[0], names[-1])
        rows = [i for i, row in enumerate(block.read("class").to_pylist()) if row["class"] == "motorway_junction"]
        if not rows:
            return []
        found = ((overture.point(row["geometry"]), dict(row["source_tags"] or []).get("ref")) for row in block.read("geometry", "source_tags").take(rows).to_pylist())
        return [[*at, ref] for at, ref in found if ref]

    release = overture.newest()
    return overture.search(work / f"junctions-{release}.json", release, "theme=base/type=infrastructure", overture.in_us, look)


def roads_at(junctions, lines):
    """The interstates each junction lies on: the nearest road, and any that shares it. An exit of a road that crosses isn't one of ours."""
    dots, road = [], []
    for name, line in lines:
        parts = np.maximum(1, np.ceil(np.hypot(*np.diff(line, axis=0).T) * 111_195 / 20).astype(int))
        i = np.repeat(np.arange(len(parts)), parts)
        t = (np.arange(parts.sum()) - np.repeat(np.cumsum(parts) - parts, parts)) / np.repeat(parts, parts)
        dots.append(line[i] + (line[i + 1] - line[i]) * t[:, None])
        road += [name] * len(i)
    tree, at = cKDTree(on_globe(np.concatenate(dots))), on_globe(np.array([j[:2] for j in junctions]))
    out = {}
    for j, near in enumerate(tree.query_ball_point(at, 60)):
        best = {}
        for i, far in zip(near, np.linalg.norm(tree.data[near] - at[j], axis=1) if near else ()):
            best[road[i]] = min(best.get(road[i], 99), far)
        out[j] = {name for name, far in best.items() if name and far <= min(best.values()) + 8}
    return out


def courses(lines):
    """A road's way through a state as single lines, one direction of it: the Census draws both, in pieces."""
    lat = float(np.concatenate(lines)[:, 1].mean())
    ids, points, ends, ways = {}, [], set(), collections.defaultdict(list)

    def node(point):
        key = round(point[0] * 1e5), round(point[1] * 1e5)
        if key not in ids:
            ids[key] = len(points)
            points.append(point)
        return ids[key]

    for line in lines:
        nodes = [node(p) for p in line]
        for a, b in zip(nodes, nodes[1:]):
            if a != b:
                ways[a].append(b)
                ways[b].append(a)
        ends |= {nodes[0], nodes[-1]}
    points = np.array(points)
    at = metres(points, lat)
    far = lambda a, b: float(np.hypot(*(at[a] - at[b])))  # noqa: E731
    ways = [[(b, far(a, b)) for b in ways[a]] for a in range(len(points))]
    # Ways over to the other direction, and over gaps.
    step, cells = 250, collections.defaultdict(list)
    for i, (x, y) in enumerate(at):
        cells[int(x // step), int(y // step)].append(i)
    for i in {*ends, *range(0, len(points), 40)}:
        x, y = (int(v // step) for v in at[i])
        near = sorted((far(i, j), j) for a in (-1, 0, 1) for b in (-1, 0, 1) for j in cells.get((x + a, y + b), ()) if j != i)
        for d, j in near[:6]:
            if d <= 240:
                ways[i].append((j, d * 1.5 + 20))
                ways[j].append((i, d * 1.5 + 20))
    left = set(range(len(points)))

    def farthest(start):
        best, back, heap, last = {start: 0.0}, {}, [(0.0, start)], start
        while heap:
            d, a = heapq.heappop(heap)
            if d > best[a]:
                continue
            last = a
            for b, w in ways[a]:
                if b in left and d + w < best.get(b, 1e18):
                    best[b], back[b] = d + w, a
                    heapq.heappush(heap, (d + w, b))
        return last, best, back

    while left:
        a, reached, _ = farthest(next(iter(left)))
        b, best, back = farthest(a)
        if best[b] <= 2 * MILE:
            left -= reached.keys()
            continue
        path = [b]
        while path[-1] != a:
            path.append(back[path[-1]])
        yield points[path], lat
        # What isn't beside this line is another: the other half of a ring, or a branch.
        beside = set()
        for i, j in zip(path, path[1:]):
            for t in np.linspace(0, 1, int(far(i, j) // 200) + 2):
                x, y = (int(v // 600) for v in at[i] + (at[j] - at[i]) * t)
                beside |= {(x + a, y + b) for a in (-1, 0, 1) for b in (-1, 0, 1)}
        left = {k for k in left if (int(at[k][0] // 600), int(at[k][1] // 600)) not in beside}


def parts(ref):
    """The number on the sign and its letters: "120A-B" is 120 and "AB"."""
    found = re.match(r"\s*(\d{1,3})(?!\d)", ref)
    return found and (int(found[1]), "".join(re.findall(rf"(?<![A-Z\d]){found[1]}[\s-]*([A-H])\b", ref) + re.findall(r"[-–/;,]\s*([A-H])\b", ref)))


def exits_along(line, lat, junctions, mine):
    """(mile along the line, number, letters, point) of every exit. Each stands in the data once for each direction, before the interchange; the middle of both is where it is."""
    at = metres(line, lat)
    step = np.diff(at, axis=0)
    length = np.hypot(*step.T)
    along = np.concatenate([[0], length.cumsum()])
    found = collections.defaultdict(list)
    for j in mine:
        p = metres(np.array([junctions[j][:2]]), lat)[0]
        t = np.clip(((p - at[:-1]) * step).sum(1) / np.maximum(length**2, 1e-9), 0, 1)
        off = np.hypot(*(at[:-1] + step * t[:, None] - p).T)
        i = int(off.argmin())
        if off[i] <= 250 and (sign := parts(junctions[j][2])):
            found[sign[0]].append(((along[i] + t[i] * length[i]) / MILE, sign[1]))
    out = []
    for number, places in found.items():
        groups = []
        for place in sorted(places):
            if groups and place[0] - groups[-1][-1][0] <= 3.5:
                groups[-1].append(place)
            else:
                groups.append([place])
        for group in groups:
            mile = (group[0][0] + group[-1][0]) / 2
            out.append((mile, number, "".join(sorted({c for _, letters in group for c in letters})), [float(np.interp(mile * MILE, along, line[:, k])) for k in (0, 1)]))
    return along / MILE, sorted(out)


def miles(along, exits, strict):
    """The mile at each point of the line, NaN where the exits don't tell it."""
    none = np.full(len(along), np.nan)
    if len({number for _, number, *_ in exits}) < 4:
        return none
    place, number = np.array([e[0] for e in exits]), np.array([e[1] for e in exits], float)
    tries = []
    for way in (1, -1):
        # Where numbers are miles, what is left between number and distance stays the same along the road.
        rest, good = number - way * place, np.zeros(len(place), bool)
        for i in range(len(place)):
            near = np.abs(place - place[i]) <= 12
            if len(set(number[near])) < 4:
                near = np.argsort(np.abs(place - place[i]), kind="stable")[:7]
            good[i] = abs(rest[i] - np.median(rest[near])) <= 1.1
        tries.append((good.mean(), way, rest, good))
    share, way, rest, good = max(tries, key=lambda t: t[0])
    if good.sum() < 4 or share < (0.8 if strict else 0.55):
        return none
    at, rest = place[good], rest[good]
    rest = np.array([np.median(rest[max(0, i - 2) : i + 3]) for i in range(len(rest))])
    out = way * along + np.interp(along, at, rest)
    # Sure only within 12 miles of an exit that agrees, where three of four around do.
    out[np.abs(along[:, None] - at[None, :]).min(1) > 12] = np.nan
    near = np.abs(along[:, None] - place[None, :]) <= 12
    out[(near & good).sum(1) < 0.75 * near.sum(1)] = np.nan
    # Where two roads run as one, it has one's numbers, then the other's again. Nothing is known in between.
    for i in np.flatnonzero(np.abs(np.diff(rest)) > 1.6):
        out[(along > at[i]) & (along < at[i + 1])] = np.nan
    return out


def thin(line, lat, most=12):
    """The points a line needs to stay within `most` metres of itself."""
    at, keep, todo = metres(line, lat), {0, len(line) - 1}, [(0, len(line) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        way = at[b] - at[a]
        t = np.clip(((at[a + 1 : b] - at[a]) @ way) / max(way @ way, 1e-9), 0, 1)
        off = np.hypot(*(at[a] + t[:, None] * way - at[a + 1 : b]).T)
        i = int(off.argmax())
        if off[i] > most:
            keep.add(a + 1 + i)
            todo += [(a, a + 1 + i), (a + 1 + i, b)]
    return sorted(keep)


def steps(values):
    whole = [round(v) for v in values]
    return [b - a for a, b in zip([0, *whole], whole)]


def main(work):
    work.mkdir(parents=True, exist_ok=True)
    states = [(row["STUSPS"], rings, np.concatenate(rings).min(0), np.concatenate(rings).max(0)) for row, rings in shapes(STATES)]
    lines = [(interstate(row), line) for row, parts_ in shapes(ROADS) for line in parts_]
    signs = junctions(work)
    on = collections.defaultdict(list)
    for j, names in roads_at(signs, lines).items():
        for name in names:
            on[name].append(j)
    ours = [(name, line) for name, line in lines if name]
    states_there = np.split(states_of(np.concatenate([line for _, line in ours]), states), np.cumsum([len(line) for _, line in ours])[:-1])
    pieces = collections.defaultdict(list)
    for (name, line), there in zip(ours, states_there):
        for run in np.split(np.arange(len(line)), np.flatnonzero(there[1:] != there[:-1]) + 1):
            if len(run) > 1 and there[run[0]]:
                pieces[str(there[run[0]]), name].append(line[run])
    roads, exits, known, all_ = collections.defaultdict(dict), {}, 0, 0
    for (state, name), lines_ in sorted(pieces.items()):
        if (state, name) in DISTRUSTED:
            continue
        for line, lat in courses(lines_):
            low, high = line.min(0) - 0.01, line.max(0) + 0.01
            mine = [j for j in on[name] if low[0] <= signs[j][0] <= high[0] and low[1] <= signs[j][1] <= high[1]]
            along, here = exits_along(line, lat, signs, mine)
            for _, number, letters, (lon, lat_) in here:
                label = str(number) + (letters if len(letters) < 2 else f"{letters[0]}-{letters[-1]}")
                # Two interstates on one road have one exit.
                if not any((label, round(lon * 50) + a, round(lat_ * 50) + b) in exits for a in (-1, 0, 1) for b in (-1, 0, 1)):
                    exits[label, round(lon * 50), round(lat_ * 50)] = (lon, lat_, label)
            at = miles(along, here, state in IN_A_ROW)
            all_ += along[-1]
            sure = np.isfinite(at) & ((state, name) not in NO_MILES)
            for run in np.split(np.arange(len(at)), np.flatnonzero(sure[1:] != sure[:-1]) + 1):
                if sure[run[0]] and along[run[-1]] - along[run[0]] >= 1:
                    known += along[run[-1]] - along[run[0]]
                    run = run[thin(line[run], lat)]
                    roads[state].setdefault(name, []).append([steps(line[run, 0] * 1e4), steps(line[run, 1] * 1e4), steps(at[run] * 100)])
    write = lambda file, data: file.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")  # noqa: E731
    for folder in ("exits", "miles"):
        (OUT / folder).mkdir(parents=True, exist_ok=True)
        for old in (OUT / folder).glob("*.json"):
            old.unlink()
    for state, found in roads.items():
        write(OUT / f"miles/{state}.json", found)
    squares = collections.defaultdict(list)
    for lon, lat, label in sorted(exits.values()):
        squares[f"{math.floor(lon / SQUARE) * SQUARE}_{math.floor(lat / SQUARE) * SQUARE}"].append((lon, lat, label))
    for name, here in squares.items():
        write(OUT / f"exits/{name}.json", {"lon": steps(e[0] * 1e4 for e in here), "lat": steps(e[1] * 1e4 for e in here), "exit": [e[2] for e in here]})
    write(HERE.parent / "src/lib/map/exit-squares.json", sorted(squares))
    write(HERE.parent / "src/lib/map/mile-states.json", sorted(roads))
    # By the road's course, however short, not by known miles: a state whose miles aren't known has to count, or a neighbor's would be taken for them.
    runs = collections.defaultdict(list)
    for state, name in sorted(pieces):
        runs[name].append(state)
    write(HERE.parent / "src/lib/map/road-states.json", {name: " ".join(runs[name]) for name in sorted(runs)})
    print(f"{len(exits)} exits in {len(squares)} squares; the miles of {known:.0f} of {all_:.0f} miles of road in {len(roads)} states")


main(pathlib.Path(sys.argv[1]))
