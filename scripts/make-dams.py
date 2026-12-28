"""Writes public/water/dams.<checksum>.json and src/lib/water-marks/dams-file.ts: the dams whose failure would likely cost
lives ("high hazard potential"), with their river. From the US Army Corps of Engineers' National Inventory of Dams in the
HIFLD archive of SeerAI, Inc. (CC BY 4.0, archived August 2025; its inspection dates go to April 2025).

pip install pyarrow && python scripts/make-dams.py [dams.parquet]

"High hazard" says what a failure would do, not how the dam is. How inspectors graded a dam is in the source and is left
out on purpose: on a map beside a warning it would be read as "this one is about to break".
"""

import collections
import hashlib
import json
import pathlib
import re
import sys
import urllib.request

import pyarrow.parquet as pq

URL = "https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/seerai/hifld/national-inventory-of-dams-nid/national-inventory-of-dams/national-inventory-of-dams.parquet/part-00000-tid-473298402616906323-fa47dcef-e5d2-4ba1-89a2-65a18a4ccb54-522-1-c000.zstd.parquet"
ROOT = pathlib.Path(__file__).parent.parent
UPPER = set("SCS WS NRCS FRS MWD WID USA II III IV VI VII VIII IX XI XII N S E W NE NW SE SW".split())
SMALL = {"of", "at", "and", "the", "to", "in", "on"}
NO_RIVER = re.compile(r"^(|unknown|none|n/?a|off-?stream|unnamed.*|not applicable|tr(ibutary)?|os|stream|creek)$", re.I)


def words(s: str) -> str:
    def word(m: re.Match) -> str:
        w = m.group()
        if w in UPPER or any(c.isdigit() for c in w):
            return w
        return w.lower() if w.lower() in SMALL and m.start() else w[0].upper() + w[1:].lower()

    return re.sub(r"[A-Za-z0-9']+", word, s) if s == s.upper() else s


def river(raw: str | None) -> str:
    """ "TR-WILSON CREEK", "MILL CREEK-TR" and "Tr Kelsey Cr" are small streams that run into the one named: only that one is known."""
    s = re.sub(r"\s+", " ", raw or "").strip(" -.,")
    if NO_RIVER.match(s):
        return ""
    small = re.sub(r"(?i)^(unnamed )?(tr|trib|tributary|unt|ut)( (to|of))?[ .-]+(the )?|[ ,-]+(tr|trib|os|offstream)\.?$", "", s).strip(" -.,")
    if NO_RIVER.match(small):
        return ""
    return ("~" if small != s else "") + words(small)


def other_names(raw: str | None, name: str) -> str:
    """What else a dam is called, for finding the one a warning names."""
    key = lambda s: re.sub(r"[^a-z0-9]+| dam$", " ", s.lower()).strip()
    seen, out = {key(name)}, []
    for part in re.split(r"[;,/]| AKA | A\.K\.A\. ", raw or "", flags=re.I):
        s = re.sub(r"\s+", " ", part).strip(" .()-")
        if len(s) > 3 and key(s) not in seen:
            seen.add(key(s))
            out.append(words(s))
    return "; ".join(out)


file = sys.argv[1] if len(sys.argv) > 1 else urllib.request.urlretrieve(URL)[0]
columns = ["NAME", "OTHER_NAMES", "RIVER_OR_STREAM", "LATITUDE", "LONGITUDE", "HAZARD_POTENTIAL"]
rows, left = {}, collections.Counter()
for r in pq.read_table(file, columns=columns).to_pylist():
    if r["HAZARD_POTENTIAL"] != "High":
        continue
    lat, lon = r["LATITUDE"], r["LONGITUDE"]
    name = words(re.sub(r"\s+", " ", r["NAME"] or "").strip())
    if not lat or not lon or not (17 < lat < 72 and -180 < lon < -64 or 13 < lat < 21 and 144 < lon < 147):
        left["position"] += 1
    elif not name:
        left["no name"] += 1
    else:
        rows[round(lon, 4), round(lat, 4), name] = [river(r["RIVER_OR_STREAM"]), *filter(None, [other_names(r["OTHER_NAMES"], name)])]
table = [[*k, *v] for k, v in sorted(rows.items())]
text = json.dumps(table, separators=(",", ":"), ensure_ascii=False)
out = ROOT / "public/water"
out.mkdir(exist_ok=True)
for old in out.glob("dams.*.json"):
    old.unlink()
name = f"dams.{hashlib.sha256(text.encode()).hexdigest()[:10]}.json"
(out / name).write_text(text)
(ROOT / "src/lib/water-marks/dams-file.ts").write_text(
    f"""/** Where the list of dams is: its name has the checksum of its contents. Made with scripts/make-dams.py. */
export const DAMS_FILE = "/water/{name}";
"""
)
print(len(table), "dams;", dict(left), "left out;", len(text) // 1024, "KB")
