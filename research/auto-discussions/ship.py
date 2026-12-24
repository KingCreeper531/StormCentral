"""Writes what the hourly job needs of the research into outlook/data/: the formula, the climatology, each square's state."""
import re
from final import *
from shapely.geometry import shape
import shapely
OUT = f"{HERE}/../../outlook/data"
q = few_climatology(); d = np.diff(q.astype(int), axis=1, prepend=0).astype(np.int8)  # steps between the ten days pack smaller
open(f"{OUT}/climate.bin.gz", "wb").write(gzip.compress(d.tobytes(), 9, mtime=0))
abbr = dict((n, a) for a, n in re.findall(r'(\w\w): "([^"]+)"', open(f"{HERE}/../../src/lib/us-states.ts").read()))
lon, lat = lonlat(); g = np.zeros((ROWS, COLS), np.uint8); codes = [""]
for s in sorted(json.load(open(f"{S}/obs/states.json")), key=lambda s: s["name"]):
    codes.append(abbr[s["name"]]); g[shapely.contains_xy(shape(s["g"]), lon, lat) & land()] = len(codes) - 1
print("squares of land without a state", (land() & (g == 0)).sum()); g[land() & (g == 0)] = 0
open(f"{OUT}/states.bin.gz", "wb").write(gzip.compress(g.tobytes(), 9, mtime=0))
M = json.load(open(f"{HERE}/model.json")); M["place"] = json.load(open(f"{HERE}/place.json")); json.dump(M, open(f"{OUT}/formula.json", "w")); json.dump(codes, open(f"{OUT}/codes.json", "w"))
