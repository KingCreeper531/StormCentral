"""Writes public/water/crossings.<square>.<checksum>.json and src/lib/water-marks/crossings-file.ts: the bridges and culverts whose
road goes under water in floods, by the US DOT's National Bridge Inventory (a work of the US government, public domain).

pip install pyarrow && python scripts/make-crossings.py [bridges.parquet]

Item 71 of the inventory says how often water goes over the road. "Occasional" is about once in 3 to 10 years, "frequent"
more often than every 3 years, and the same digit means different things on different roads (FHWA Coding Guide). What we make of it:
  1  frequent: a 3 on a local road or minor collector
  2  occasional or frequent: a 2 anywhere
  3  occasional: a 4 on a local road or minor collector, a 3 on a bigger one
  4  occasional, and only the road beside the bridge: a 3 on an interstate or freeway
A bridge that is closed is left out, and so is one whose position is wrong (`misplaced`, KNOWN_WRONG).
"""

import collections
import gzip
import hashlib
import json
import math
import pathlib
import re
import struct
import sys
import urllib.request

import pyarrow.parquet as pq

URL = "https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/portolan-mirrors/us-ntad/bridges/bridges.parquet"
SIDE = 8
ROOT = pathlib.Path(__file__).parent.parent
# Rural minor collectors, rural local roads and urban local streets (item 26).
MINOR = {"08", "09", "19"}
FREEWAYS = {"01", "11", "12"}
FAR_KM = 10
# Wrong by their own description, though another bridge is near or they lie within their county's box: state, county, road, creek.
KNOWN_WRONG = {
    ("29", "061", "YARD AVE", "BIG BR"),  # Missouri: described in township 58, stands in township 63, 50 km north
    ("48", "245", "SH 124", "DRAW"),  # Texas: described northeast of SH 73, stands far south of it in another county
}
DIRECTIONS = set("N S E W NE NW SE SW II III IV BIA".split())
SMALL = {"of", "at", "and", "the", "to", "in"}
NOTHING = re.compile(r"^(|no data entered|unnamed.*|unknown.*|n/?a|none|local road|local rd\.?|road|rd|street|stream|waterway|water|creek|draw|drain(age)?|branch|ditch|slough|wash|gully|swale|dry|canal|river|culvert|low water( crossing)?)$", re.I)


def tidy(name: str | None) -> str:
    """ "BASSE RD" as "Basse Rd"; what names nothing as ""."""
    s = re.sub(r"\s+", " ", (name or "").replace("'", "'").strip(" '\".,-"))
    if NOTHING.match(s):
        return ""
    if s != s.upper():
        return s

    def word(m: re.Match) -> str:
        w = m.group()
        # "FM 485", "US-54" and "TR-229", but "Honey Cr".
        if w in DIRECTIONS or any(c.isdigit() for c in w) or (len(w) <= 4 and re.match(r"[ -]+\d", s[m.end() :])):
            return w
        return w.lower() if w.lower() in SMALL and m.start() else w[0] + w[1:].lower()

    return re.sub(r"[A-Z0-9']+", word, s)


if len(sys.argv) > 1:
    file = sys.argv[1]
else:
    file, _ = urllib.request.urlretrieve(URL)
columns = ["geometry", "STATE_CODE_001", "COUNTY_CODE_003", "FACILITY_CARRIED_007", "FEATURES_DESC_006A", "WATERWAY_EVAL_071", "FUNCTIONAL_CLASS_026", "OPEN_CLOSED_POSTED_041"]
bridges = [(struct.unpack("<dd", r["geometry"][5:21]), r) for r in pq.read_table(file, columns=columns).to_pylist() if r["geometry"]]
counties = collections.defaultdict(list)
for i, ((lon, lat), r) in enumerate(bridges):
    counties[r["STATE_CODE_001"], r["COUNTY_CODE_003"]].append((lon, lat, i))


def misplaced(lon: float, lat: float, r: dict, me: int) -> bool:
    """Far from every other bridge of its county, and outside of the box around them: a lone crossing inside is mostly just that, on a ranch road."""
    others = [(a, b) for a, b, i in counties[r["STATE_CODE_001"], r["COUNTY_CODE_003"]] if i != me]
    k = 111.2 * math.cos(math.radians(lat))
    if not others or min(math.hypot((a - lon) * k, (b - lat) * 111.2) for a, b in others) <= FAR_KM:
        return False
    x, y = zip(*others)
    return not (min(x) <= lon <= max(x) and min(y) <= lat <= max(y))


rows = []
left = collections.Counter()
for me, ((lon, lat), r) in enumerate(bridges):
    code, road = r["WATERWAY_EVAL_071"], r["FUNCTIONAL_CLASS_026"]
    kind = 2 if code == "2" else 1 if code == "3" and road in MINOR else 4 if code == "3" and road in FREEWAYS else 3 if code == "3" or (code == "4" and road in MINOR) else 0
    if not kind:
        continue
    if r["OPEN_CLOSED_POSTED_041"] == "K":
        left["closed"] += 1
    elif (r["STATE_CODE_001"], r["COUNTY_CODE_003"], (r["FACILITY_CARRIED_007"] or "").strip(), (r["FEATURES_DESC_006A"] or "").strip()) in KNOWN_WRONG or misplaced(lon, lat, r, me):
        left["position"] += 1
        print("  not where its county is:", r["FACILITY_CARRIED_007"], "at", r["FEATURES_DESC_006A"], lat, lon)
    else:
        rows.append([round(lon, 4), round(lat, 4), tidy(r["FACILITY_CARRIED_007"]), tidy(r["FEATURES_DESC_006A"]), kind])
rows.sort()
# In squares of 8 degrees: somebody under a flood warning needs one or two of them.
squares = collections.defaultdict(list)
for row in rows:
    squares[math.floor(row[0] / SIDE), math.floor(row[1] / SIDE)].append(row)
out = ROOT / "public/water"
out.mkdir(exist_ok=True)
for old in out.glob("crossings.*.json"):
    old.unlink()
names, sizes = {}, []
for (x, y), part in sorted(squares.items()):
    text = json.dumps(part, separators=(",", ":"), ensure_ascii=False)
    names[f"{x},{y}"] = name = f"{x},{y}.{hashlib.sha256(text.encode()).hexdigest()[:10]}".replace(",", "_")
    (out / f"crossings.{name}.json").write_text(text)
    sizes.append(len(gzip.compress(text.encode())) // 1024)
(ROOT / "src/lib/water-marks/crossings-file.ts").write_text(
    f"""/** Where the lists of crossings are, by square: longitude and latitude in steps of CROSSINGS_SIDE. A name has the checksum of its contents. Made with scripts/make-crossings.py. */
export const CROSSINGS_SIDE = {SIDE};
export const CROSSINGS_FILES: Readonly<Record<string, string>> = {{
"""
    + "".join(f'  "{k}": "{v}",\n' for k, v in names.items())
    + "};\n"
)
print(len(rows), "crossings;", dict(collections.Counter(r[4] for r in rows)), dict(left), "left out;", len(sizes), "files, at most", max(sizes), "KB packed,", sum(sizes), "in all")
