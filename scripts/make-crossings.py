"""Writes public/water/crossings.<checksum>.json and src/lib/water-marks/crossings-file.ts: the bridges and culverts whose
road goes under water in floods, by the US DOT's National Bridge Inventory (a work of the US government, public domain).

pip install pyarrow && python scripts/make-crossings.py [bridges.parquet]

Item 71 of the inventory says how often water goes over the road. "Occasional" is about once in 3 to 10 years, "frequent"
more often than every 3 years, and the same digit means different things on different roads (FHWA Coding Guide):
  3 on a local road or minor collector: frequent. 3 elsewhere: occasional. 2: occasional or frequent. 0: closed, left out.
"""

import collections
import hashlib
import json
import pathlib
import re
import struct
import sys
import urllib.request

import pyarrow.parquet as pq

URL = "https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/portolan-mirrors/us-ntad/bridges/bridges.parquet"
ROOT = pathlib.Path(__file__).parent.parent
# Rural minor collectors, rural local roads and urban local streets (item 26).
MINOR = {"08", "09", "19"}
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
columns = ["geometry", "STATE_CODE_001", "FACILITY_CARRIED_007", "FEATURES_DESC_006A", "WATERWAY_EVAL_071", "FUNCTIONAL_CLASS_026", "OPEN_CLOSED_POSTED_041"]
bridges = [(struct.unpack("<dd", r["geometry"][5:21]), r) for r in pq.read_table(file, columns=columns).to_pylist() if r["geometry"]]
# Some positions are mistyped: those far from all other bridges of their state are left out.
where = collections.defaultdict(lambda: ([], []))
for (lon, lat), r in bridges:
    where[r["STATE_CODE_001"]][0].append(lon)
    where[r["STATE_CODE_001"]][1].append(lat)
reach = {}
for state, axes in where.items():
    ends = []
    for v in axes:
        v.sort()
        lo, hi = v[len(v) // 1000], v[-1 - len(v) // 1000]
        ends.append((lo - 0.3, hi + 0.3))
    reach[state] = ends
rows = []
left = collections.Counter()
for (lon, lat), r in bridges:
    code = r["WATERWAY_EVAL_071"]
    if code not in ("2", "3"):
        continue
    if r["OPEN_CLOSED_POSTED_041"] == "K":
        left["closed"] += 1
        continue
    (w, e), (s, n) = reach[r["STATE_CODE_001"]]
    if not (w <= lon <= e and s <= lat <= n):
        left["position"] += 1
        continue
    often = code == "3" and r["FUNCTIONAL_CLASS_026"] in MINOR
    rows.append([round(lon, 5), round(lat, 5), tidy(r["FACILITY_CARRIED_007"]), tidy(r["FEATURES_DESC_006A"]), int(often)])
rows.sort()
text = json.dumps(rows, separators=(",", ":"), ensure_ascii=False)
name = f"crossings.{hashlib.sha256(text.encode()).hexdigest()[:10]}.json"
out = ROOT / "public/water"
out.mkdir(exist_ok=True)
for old in out.glob("crossings.*.json"):
    old.unlink()
(out / name).write_text(text)
(ROOT / "src/lib/water-marks/crossings-file.ts").write_text(
    f"""/** Where the list of crossings is: its name has the checksum of its contents. Made with scripts/make-crossings.py. */
export const CROSSINGS_FILE = "/water/{name}";
"""
)
print(len(rows), "crossings,", sum(r[4] for r in rows), "of them often;", dict(left), "left out;", len(text) // 1024, "KB")
