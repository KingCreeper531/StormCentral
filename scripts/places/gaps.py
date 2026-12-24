"""
Where one of the lists has nothing, or only a part, so that the app doesn't say "none mapped" there: src/lib/places/gaps.ts.

A state is drawn in boxes of a twentieth of a degree (about 5 km). A box belongs to the state where most of its people live.
"""
import collections
import json

import numpy as np

# In the states' own numbers: Michigan licenses about 4,500 homes for adults, Pennsylvania about 1,000, and the archived list
# has none of them. Of three others it has the big ones only: Georgia (300 of about 2,900), Hawaii (14, without the 465
# licensed care homes) and Washington (537, without its small adult family homes). Medicare's nursing homes are complete
# everywhere. No list has a mobile home park in Puerto Rico, Hawaii or D.C., and no survey asked Puerto Rico's private schools.
MISSING = {
    "MI": ["assistedLiving"],
    "PA": ["assistedLiving"],
    "GA": ["assistedLiving"],
    "WA": ["assistedLiving"],
    "HI": ["assistedLiving", "mobileHomes"],
    "DC": ["assistedLiving", "mobileHomes"],
    "PR": ["assistedLiving", "mobileHomes", "privateSchools"],
}
BOXES = 20  # to a degree
# Fewer homes than this for 10,000 people that aren't Medicare's, and a state should be looked at.
FEW = 0.2


def boxes(states):
    """{state: {(square's lat, lon): numbers of its boxes, row by row from the south-west corner}}, and {(lat, lon): people's states}"""
    most, squares = {}, collections.defaultdict(set)
    for state, (lon, lat, people) in states.items():
        east, north = np.floor(np.asarray(lon) * BOXES + 1e-9).astype("i8"), np.floor(np.asarray(lat) * BOXES + 1e-9).astype("i8")
        there, which = np.unique(np.stack([north, east], 1), axis=0, return_inverse=True)
        for (row, col), count in zip(there.tolist(), np.bincount(which.ravel(), people).tolist()):
            squares[row // BOXES, col // BOXES].add(state)
            if count > most.get((row, col), (0, ""))[0]:
                most[row, col] = count, state
    found = collections.defaultdict(lambda: collections.defaultdict(list))
    for (row, col), (_, state) in most.items():
        found[state][row // BOXES, col // BOXES].append(row % BOXES * BOXES + col % BOXES)
    return found, squares


def table(states):
    """{(lat, lon): {state: its boxes as hexadecimal digits, or "" when everyone in the square lives in it}}"""
    found, squares = boxes(states)
    out = collections.defaultdict(dict)
    for state in MISSING:
        for square, numbers in found.get(state, {}).items():
            bits = sum(1 << (BOXES * BOXES - 1 - number) for number in numbers)
            out[square][state] = "" if squares[square] == {state} else f"{bits:0{BOXES * BOXES // 4}x}"
    return dict(sorted(out.items()))


def write(file, states, write_code):
    missing = "\n".join(f"  {state}: {json.dumps(what)}," for state, what in MISSING.items())
    write_code(file, "MISSING", f"{{\n{missing}\n}}")
    rows = "\n".join(f'  "{lat}_{lon}": {{ {", ".join(f"{state}: {json.dumps(bits)}" for state, bits in inside.items())} }},' for (lat, lon), inside in table(states).items())
    write_code(file, "BOXES", f"{{\n{rows}\n}}")


def look_at(care, states):
    """Says which other states have hardly any assisted living."""
    homes = collections.Counter(place["state"] for place in care if place["source"] != "medicare")
    for state, (_, _, people) in states.items():
        if (many := homes[state] / people.sum() * 10_000) < FEW and "assistedLiving" not in MISSING.get(state, ()):
            print(f"  Look at {state}: only {homes[state]} care homes that aren't Medicare's, {many:.2f} for 10,000 people. Is its list whole? (scripts/places/gaps.py)")
