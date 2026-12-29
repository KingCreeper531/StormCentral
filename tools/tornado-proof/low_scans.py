"""
Which radars scan below their half degree first, and whether version 1's reader still finds its two scans there (0.5 and 0.9 degrees).

  python low_scans.py <tornado-look folder> <day> <hour UTC>

Reads only the scan pattern (message 5) at the head of one volume per radar and prints the angles in question: no weather, not even which pattern it was.
The choice is decode.ts's askFor and the app's reader, which takes the first scan within a quarter degree of the angle it is asked for.
"""
import datetime as dt
import struct
import sys
from concurrent.futures import ThreadPoolExecutor

look, day, hour = sys.argv[1], dt.date.fromisoformat(sys.argv[2]), int(sys.argv[3])
sys.path.insert(0, look)
import radar  # noqa: E402
from storms import RADARS  # noqa: E402

when = dt.datetime.combine(day, dt.time(hour), radar.UTC).timestamp()


def angles(site):
    v = radar.volumes("K" + site, day)
    if not v:
        return site, None
    head = radar.get(f"{radar.L2}/{v[min(v, key=lambda x: abs(x - when))]}", {"Range": "bytes=0-399999"}).content
    r, at = radar.unpack(head)[0][0], 0
    while at + 28 <= len(r):
        words, kind = struct.unpack_from(">H", r, at + 12)[0], r[at + 15]
        if kind == 5 and (n := struct.unpack_from(">H", r, at + 34)[0]):
            return site, [round(struct.unpack_from(">H", r, at + 50 + i * 46)[0] * 360 / 65536, 2) for i in range(n)]
        at += 12 + 2 * words if kind == 31 else 2432
    return site, None


def pick(cuts, want):
    best = min(cuts, key=lambda x: abs(x - want))
    if abs(best - want) > 0.3:
        return None
    ask = best + 0.2 if any(x < best - 0.05 and best - x <= 0.25 for x in cuts) else best
    return next((x for x in cuts if abs(x - ask) <= 0.25), None)


with ThreadPoolExecutor(16) as ex:
    got = {s: c for s, c in ex.map(angles, sorted(RADARS)) if c}
low = {s: min(c) for s, c in got.items() if min(c) < 0.44}
print(f"{day}: {len(got)} of {len(RADARS)} radars read, {len(low)} scan lower first:", " ".join(f"{s} {x}" for s, x in low.items()))
print("first scan isn't 0.48 at", {s: pick(c, 0.5) for s, c in got.items() if pick(c, 0.5) != 0.48} or "none")
print("second scan there, but not 0.88, at", {s: pick(c, 0.9) for s, c in got.items() if pick(c, 0.9) not in (None, 0.88)} or "none")
