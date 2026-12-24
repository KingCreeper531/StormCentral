"""
Mobile home parks, from the open list of Homeland Security (HIFLD). It ended in August 2025, and there is no newer one;
the archive at source.coop/seerai/hifld still has it. Each park was looked at once between 2013 and 2024.
"""
import collections
import datetime
import re
import sys

from .addresses import address_key
from .by_hand import GONE_PARKS
from .names import plain, the_first, tidy
from .near import Groups, metres, pairs
from .net import Left, bucket
from .overture import MARKED

ARCHIVE = "https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/"
WORDS = [
    (r"\bM ?\.?H ?\.?P(K|ARK)?S\b\.?", "MOBILE HOME PARKS"), (r"\bM ?\.?H ?\.?P(K|ARK)?\b\.?", "MOBILE HOME PARK"),
    (r"\bMHC\b", "MOBILE HOME COMMUNITY"), (r"\bMHE\b", "MOBILE HOME ESTATES"),
    (r"\bMFD\b\.?|\bMFG\b\.?|\bMANUF\b\.?", "MANUFACTURED"), (r"\bTP\b", "TRAILER PARK"), (r"\bMP\b", "MOBILE PARK"),
    (r"\bMOBILE ?HM\b", "MOBILE HOME"), (r"\bMOBILEHOME(?=S?\b)", "MOBILE HOME"), (r"\bMH\b", "MOBILE HOME"),
    (r"\bMBL\b", "MOBILE"), (r"\bM/(?=ESTATES|HOME|PARK)", "MOBILE "),
    (r"\bTRLR\b|\bTRL(?= (PK|PARK|CT|COURT))", "TRAILER"), (r"\bPR?K\b", "PARK"), (r"\bCRT\b|\bCT\b", "COURT"),
    (r"\bCTS\b", "COURTS"), (r"\bEST\b\.?$", "ESTATES"), (r"\bREC\. VEHICLE|\bR/V\b", "RV"),
    (r"\bREC\b\.?", "RECREATION"), (r"\bASSN\b\.?|\bASSOC\b\.?", "ASSOCIATION"), (r"\bCOMM\b\.?$", "COMMUNITY"),
]  # fmt: skip
NO_NAME = {"", "NOT AVAILABLE", "US STREETS", "UNKNOWN", "NONE", "NO NAME", "UNNAMED", "N/A"}
MOBILE = re.compile(r"MOBILE|MANUFACTURED|\bTRAILER|HOUSING")
CAMPING = re.compile(r"\bRVS?\b|RECREATIONAL VEHICLE|CAMP ?(GROUND|SITE)|\bKOA\b|TRAVEL (TRAILER|PARK|RESORT)|\bJELLYSTONE\b")
COMMON = re.compile(r"\b(MOBILE|HOMES?|MANUFACTURED|TRAILER|PARKS?|COURTS?|COMMUNITY|ESTATES?|VILLAGE|RV|AND|THE|ASSOCIATION|LLC|INC)\b| ")
COLUMNS = ["OBJECTID", "NAME", "ADDRESS", "ZIP", "STATE", "LATITUDE", "LONGITUDE", "STATUS", "TYPE", "UNITS", "VAL_DATE"]
# The archive cut the dates (milliseconds since 1970) to 32 bits. They are whole days, which makes them exact again.
DAYS = {(day * 86_400_000 + 2**31) % 2**32 - 2**31: day for day in range(14_600, 20_500)}


def park_name(name):
    name = tidy(re.sub(r"(?<=\b[A-Z0-9])\\(?=[A-Z0-9]\b)", " & ", name or "")).upper()
    if name in NO_NAME or not re.search(r"[A-Z]{2}", name):
        return None
    name = re.sub(r"\bMC (?=[A-Z]{3})", "MC", name)
    name = re.sub(r"^.*\bD/?B/?A\b ?", "", name)  # "HOLDING LLC DBA SUNNY MHP"
    name = re.sub(r"[ /(-]+[AF]/?K/?A\b.*$", "", name) or name
    for short, long in WORDS:
        name = re.sub(short, long, name)
    name = the_first(re.sub(r"[\s,]+(INC|LLC|L\.L\.C|LP|LLP|LTD|CORP|CO)\b\.?$", "", name))
    return tidy(re.sub(r"\b(\w+) PARK PARK\b", r"\1 PARK", name)) or None


def archived(work, folder, source):
    """The files of a list in the archive."""
    keys = [key for key in bucket(ARCHIVE, f"seerai/hifld/{folder}/") if "/part-" in key and key.endswith(".parquet")]
    if not keys:
        sys.exit(f"{source}: nothing at {ARCHIVE}seerai/hifld/{folder}/ any more")
    return [work.save(ARCHIVE + key) for key in keys]


def middles(points):
    """{ZIP code: the middle of what is known there}, from (ZIP code, longitude, latitude)."""
    there = collections.defaultdict(list)
    for code, lon, lat in points:
        if re.fullmatch(r"\d{5}", code or "") and code != "00000":
            there[code].append((lon, lat))
    return {code: tuple(sorted(along)[len(at) // 2] for along in zip(*at)) for code, at in there.items() if len(at) >= 4}


def same_park(a, b, away):
    """Two signs at one gate stay two, and across the street is a second park nearly every time (12 pairs looked at)."""
    named = a["plain"] and b["plain"]
    if named and (a["plain"] == b["plain"] or away <= 500 and a["short"] and a["short"] == b["short"]):
        return "same name"
    if away <= 500 and a["address"] and a["address"] == b["address"] and (not named or a["short"][:5] == b["short"][:5]):
        return "same address"
    return "same spot" if away <= 25 and not named else None


def read(work, names, known, closed):
    """`known`: (ZIP code, longitude, latitude) of other places, to notice points that are far off. `closed`: see overture.Closed."""
    import pyarrow.parquet as parquet

    rows = []
    for file in archived(work, "mobile-home-parks", "Mobile home parks"):
        rows += parquet.read_table(file, columns=COLUMNS).to_pylist()
    work.rows("Mobile home parks", len(rows), "2013 to 2024", ARCHIVE + "seerai/hifld/mobile-home-parks/")
    left, parks = Left(), []
    for row in rows:
        name = park_name(row["NAME"])
        mobile = name and MOBILE.search(CAMPING.sub("", name))
        if row["STATUS"] == "CLOSED":
            left["marked closed"] += 1
        elif str(int(row["OBJECTID"])) in GONE_PARKS:
            left["gone, by hand"] += 1
        elif not mobile and (row["TYPE"] != "MOBILE HOME PARK" or name and CAMPING.search(name)):
            left["only for campers, or not known what for"] += 1
        else:
            if name and closed.has(name, (row["LONGITUDE"], row["LATITUDE"])):
                left.look.append({"why": MARKED, "id": int(row["OBJECTID"]), "name": name, "address": f"{row['ADDRESS']}; {row['ZIP']}, {row['STATE']}"})
            parks.append(
                dict(
                    id=int(row["OBJECTID"]), name=name, at=(row["LONGITUDE"], row["LATITUDE"]), zip=row["ZIP"], state=row["STATE"], units=row["UNITS"] or 0,
                    day=DAYS.get(row["VAL_DATE"], 0), address=address_key(row["ADDRESS"]), plain=plain(name), short=COMMON.sub("", plain(name)),
                )
            )  # fmt: skip
    middle = middles([*known, *((park["zip"], *park["at"]) for park in parks)])
    near = [park for park in parks if park["zip"] not in middle or metres(middle[park["zip"]], park["at"]) <= 40_000]
    left["more than 40 km from the rest of its ZIP code"] = len(parks) - len(near)

    groups = Groups(len(near))
    for i, j, away in pairs([park["at"] for park in near], 1000):
        if same_park(near[i], near[j], away):
            groups.join(i, j)
    places = []
    for group in groups.all():
        group = [near[i] for i in group]
        main = min(group, key=lambda park: (not park["name"], -park["units"], park["id"]))
        seen = datetime.date(1970, 1, 1) + datetime.timedelta(max(park["day"] for park in group))
        if seen.year < 2009:
            sys.exit(f"Mobile home park {main['id']} has no date that can be read")
        name = names.write(main["name"]) if main["name"] else None
        places.append(dict(id=str(main["id"]), name=name, lat=main["at"][1], lon=main["at"][0], state=main["state"], source="hifld-archive", year=seen.year))
    left["the same as another"] = len(near) - len(places)
    return places, left
