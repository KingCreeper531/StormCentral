"""Who lived where on April 1, 2020: every block of the Census, from the Census Bureau's own files."""
import sys
import zipfile

import numpy as np

from .net import Remote

URL = "https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171"
STATES = dict(
    pair.split(":")
    for pair in """al:Alabama ak:Alaska az:Arizona ar:Arkansas ca:California co:Colorado ct:Connecticut de:Delaware
dc:District_of_Columbia fl:Florida ga:Georgia hi:Hawaii id:Idaho il:Illinois in:Indiana ia:Iowa ks:Kansas ky:Kentucky
la:Louisiana me:Maine md:Maryland ma:Massachusetts mi:Michigan mn:Minnesota ms:Mississippi mo:Missouri mt:Montana
ne:Nebraska nv:Nevada nh:New_Hampshire nj:New_Jersey nm:New_Mexico ny:New_York nc:North_Carolina nd:North_Dakota
oh:Ohio ok:Oklahoma or:Oregon pa:Pennsylvania ri:Rhode_Island sc:South_Carolina sd:South_Dakota tn:Tennessee tx:Texas
ut:Utah vt:Vermont va:Virginia wa:Washington wv:West_Virginia wi:Wisconsin wy:Wyoming pr:Puerto_Rico""".split()
)
# The published counts: the 50 states and D.C., and Puerto Rico.
EVERYONE = 331_449_281 + 3_285_874


def read_state(code, name):
    """Longitude, latitude and people of a state's blocks. Only one of the four files in its .zip is read, off the net."""
    archive = zipfile.ZipFile(Remote(f"{URL}/{name}/{code}2020.pl.zip", ahead=8_000_000))
    blocks, total = [], None
    with archive.open(f"{code}geo2020.pl") as lines:
        for line in lines:
            level = line.split(b"|", 4)[2:4]
            # 750 is a block, 040 with 00 the whole state. The point is the Bureau's own, inside the block.
            if level[0] == b"750":
                people, _, lat, lon = line.split(b"|")[90:94]
                if people != b"0":
                    blocks.append((float(lon), float(lat), int(people)))
            elif level == [b"040", b"00"]:
                total = int(line.split(b"|")[90])
    lon, lat, people = np.array(blocks, dtype="f8").T
    if total != people.sum():
        sys.exit(f"The blocks of {name} add up to {people.sum():,.0f} people, not to {total:,}")
    return lon, lat, people.astype("i4")


def by_state(work):
    """{"AL": longitude, latitude and people of every block of the state where anyone lived}"""
    folder = work.folder / "census-2020"
    folder.mkdir(exist_ok=True)
    states = {}
    for code, name in STATES.items():
        file = folder / f"{code}.npz"
        if not file.exists():
            print("  reading", name, flush=True)
            part = folder / f"{code}.part.npz"
            np.savez_compressed(part, **dict(zip(("lon", "lat", "people"), read_state(code, name))))
            part.replace(file)
        with np.load(file) as state:
            states[code.upper()] = [state[key] for key in ("lon", "lat", "people")]
    everyone = [people for _, _, people in states.values()]
    if (total := sum(int(people.sum()) for people in everyone)) != EVERYONE:
        sys.exit(f"The blocks have {total:,} people, not the {EVERYONE:,} of the 2020 Census")
    work.rows("Census 2020, blocks with people", sum(map(len, everyone)), "April 1, 2020", URL)
    return states


def blocks(states):
    """The same for the whole country at once."""
    return [np.concatenate(parts) for parts in zip(*states.values())]
