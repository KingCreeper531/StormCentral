"""Whether a place lies where its own row says: in its state, and not far from where people live."""
import collections
import math
import sys

# The Census Bureau's numbers of the states.
NUMBERS = dict(
    pair.split(":")
    for pair in """01:AL 02:AK 04:AZ 05:AR 06:CA 08:CO 09:CT 10:DE 11:DC 12:FL 13:GA 15:HI 16:ID 17:IL 18:IN 19:IA 20:KS
    21:KY 22:LA 23:ME 24:MD 25:MA 26:MI 27:MN 28:MS 29:MO 30:MT 31:NE 32:NV 33:NH 34:NJ 35:NM 36:NY 37:NC 38:ND 39:OH
    40:OK 41:OR 42:PA 44:RI 45:SC 46:SD 47:TN 48:TX 49:UT 50:VT 51:VA 53:WA 54:WV 55:WI 56:WY 60:AS 66:GU 69:MP 72:PR
    78:VI""".split()
)
# [west, south, east, north] of the islands that have a census of their own.
ISLANDS = {"GU": (144.5, 13.1, 145.1, 13.8), "MP": (144.8, 13.9, 146.2, 20.7), "VI": (-65.2, 17.6, -64.5, 18.5), "AS": (-171.2, -14.6, -168.1, -11)}

# Boxes of a tenth of a degree. A place is at home in a box where people of its state live, or up to so many next to it:
# about 35 km. Alaska's airports lie further out.
STEP = 0.1
REACH = {"AK": 12}
USUAL = 3
# More strays than this share of a kind mean that the list is broken, not a row of it.
MOST_STRAYS = 0.003


def box(lon, lat):
    return math.floor(lon / STEP), math.floor(lat / STEP)


class Homes:
    """Where the people of each state live."""

    def __init__(self, states):
        """`states`: {"AL": (longitudes, latitudes) of its blocks with people}"""
        import numpy as np

        self.near = {}
        for state, (lon, lat) in states.items():
            reach = REACH.get(state, USUAL)
            boxes = {*zip(np.floor(np.asarray(lon) / STEP).astype(int).tolist(), np.floor(np.asarray(lat) / STEP).astype(int).tolist())}
            # A box is narrower in the north.
            self.near[state] = {
                (x + dx, y + dy) for x, y in boxes for wide in [round(reach / max(0.2, math.cos(math.radians(y * STEP))))]
                for dx in range(-wide, wide + 1) for dy in range(-reach, reach + 1)
            }  # fmt: skip

    def has(self, state, lon, lat):
        if state in ISLANDS:
            west, south, east, north = ISLANDS[state]
            return west <= lon <= east and south <= lat <= north
        # A state nobody knows isn't one.
        return box(lon, lat) in self.near.get(state, ())


def at_home(kind, places, homes, left):
    """The places without those that lie outside the state their row names. Stops when there are too many for single mistakes."""
    good, strays = [], collections.Counter()
    for place in places:
        if homes.has(place["state"], place["lon"], place["lat"]):
            good.append(place)
        else:
            strays[place["state"]] += 1
            left.put("not in the state its row names", id=place["id"], name=place["name"], address=f"{place['lat']}, {place['lon']}, not in {place['state']}")
    if sum(strays.values()) > max(3, MOST_STRAYS * len(places)):
        first = [row for row in left.rows if row["why"] == "not in the state its row names"][:5]
        sys.exit(f"{kind}: {sum(strays.values()):,} of {len(places):,} places aren't in the state their row names, like {first}. Nothing was written: has the list new columns?")
    return good
