"""The checksums of six counted runs of 2026, from the inputs that were loaded for the count (y/), not loaded again. usage, in the study's data folder: counted.py"""
import datetime as dt, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.dirname(HERE)]; sys.argv = [sys.argv[0], "shadow"]
import numpy as np, final, repair, shadow
from learn import lat, lon
from score import climate
J, clim, out = json.load(open(f"{HERE}/../today-frozen.json")), climate(final.T["any"], lat, lon, range(2000, 2015)), {}
for d in ("2026-03-03", "2026-04-14", "2026-05-18", "2026-06-11", "2026-07-20", "2026-08-07"):
    day, out[d] = dt.date.fromisoformat(d), {}
    for l in J["leads"]:
        m, cols, own, to = J["mapped"].get(str(l)), [], None, None
        if m: cols = [repair.learn.NAMES.index(n) for n in m["names"]]; own, to = ({(int(k[0]), int(k[1])): np.array(v) for k, v in m[x].items()} for x in ("own", "to"))
        out[d][l] = shadow.seal(final.line(J["correction"][str(l)], [repair.chances(l, repair.raw([day], l, clim, cols, own, to))])[0])
json.dump(out, open(f"{HERE}/counted.json", "w"), indent=1)
