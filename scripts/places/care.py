"""
Nursing homes that Medicare lists now, and assisted living homes, which no newer national list has than the archived one
of Homeland Security (rows of 2020 to 2023).
"""
import collections
import re

from .addresses import alike, capitals, close_street, same_street, street
from .by_hand import CLOSED_HOMES
from .medicare import AGREE, Point, at, by, digits, groups, overture_point, score, town, whose
from .names import Ends, care_name, clean, plain
from .near import Near, metres
from .overture import MARKED, Closed

ELSEWHERE = "one list has the place, and one we can only check with has the address elsewhere"
IS_CARE = re.compile(r"nursing|assisted_living_facility|retirement_home|senior_citizen_service|memory_care_facility|rehabilitation_center|hospital")

# Maine and Vermont call every home a nursing home in the archive. These are the residential ones: Medicare lists the nursing
# homes itself, and below seven beds most are single flats of people with a disability ("280 Main St Apt B").
ALL_CALLED_NURSING = {"ME", "VT"}
NURSING = re.compile(r"NURSING|REHAB|HEALTH ?-?CARE|HEALTH CENTER|CONVALESCENT", re.I)
# Without a type the archive has all homes of these states, and in others hospitals, clinics and offices beside a few homes.
NO_TYPE = {"FL", "ID", "IN"}
SAYS_SO = re.compile(r"\bLIVING\b|\bCARE HOME\b|\bHOME, THE\b|^VILLAGE HOUSE$", re.I)
NOBODY_LIVES_THERE = {
    "a hospice without beds": re.compile(r"\bHOSPICE\b", re.I),
    "a clinic": re.compile(r"\bSURGERY\b|\bSURGICAL\b|\bENDOSCOPY\b|\bDIALYSIS\b|\bIMAGING\b|\bMAMMOGRAPHY\b", re.I),
    "only by day": re.compile(r"^(?!.*\b(LIVING|HOMES?|RESIDEN\w*)\b).*\bDAY ?CARE\b", re.I),
}


def not_a_home(row):
    """Why a row of the archive isn't an assisted living home, or None."""
    name, beds = row["NAME"] or "", max(row["BEDS"] or 0, 0)
    if row["TYPE"] == "NURSING HOME":
        return None if row["state"] in ALL_CALLED_NURSING and beds >= 7 and not NURSING.search(name) else "a nursing home, and Medicare's list is newer"
    for why, pattern in NOBODY_LIVES_THERE.items():
        if pattern.search(name) and not (beds and "hospice" in why):
            return why
    # Utah lists offices of home care, clinics and hospitals too. Its homes all have beds.
    if row["state"] == "UT" and (not beds or re.search(r"\bHOSPITAL\b|\bBEHAVIORAL\b", name)):
        return "an office, a clinic or a hospital"
    if row["TYPE"] != "ASSISTED LIVING" and row["state"] not in NO_TYPE and not SAYS_SO.search(name):
        return "without a type, and not a home by its name"
    return None


def whole_names(lists):
    """Puts the end back on names that the lists cut off: Medicare after 50 letters, the archive after 50 or 64, by state."""
    names = [clean(name) for name in [row["Provider Name"] for row in lists.nursing] + [row["NAME"] for row in lists.old_homes]]
    towns = {row["City/Town"] for row in lists.nursing} | {row["CITY"] or "" for row in lists.old_homes}
    short, long = Ends(names, 50, towns), Ends(names, 64, towns)
    # Two spaces in a row count too, so it is asked before the name is cleaned.
    return lambda name: (short if len(name) <= 50 else long).whole(name)


def without_county(row, name):
    """In Oklahoma the archive wrote the county behind the name: "WICKSHIRE OKLAHOMA CITY CLEVELAND"."""
    if row["state"] != "OK":
        return name
    # Some have the name of another county.
    counties = {(row["COUNTY"] or "OKLAHOMA").strip().upper(), "OKLAHOMA", "LEFLORE", "NOBLE", "GREER", "OSAGE", "OTTAWA", "TILLMAN"}
    return re.sub(rf"(?<! OF)(?<! AT)(?<! THE)(?<!-) ({'|'.join(map(re.escape, counties))})$", "", name, flags=re.I).rstrip(" ,-")


def address_of(row):
    """Medicare's address of a nursing home. In Queens a house number is two, and it often loses the dash: "71 44 Yellowstone Boulevard"."""
    in_queens = row["State"] == "NY" and re.match(r"11[013456]", row["ZIP Code"])
    return re.sub(r"^(\d{1,3})\s*-?\s+(\d\d)(?=\s+\S)", r"\1-\2", row["Provider Address"]) if in_queens else row["Provider Address"]


def own_point(row):
    """Medicare's point of a nursing home. Footnote 22: it has no address it could look up."""
    return (float(row["Longitude"]), float(row["Latitude"])) if row["Geocoding Footnote"] != "22" and row["Latitude"] else None


def uncut(name, whole):
    """Medicare cut some names in the middle of a word: "SOUTH MOUNTAIN RESTORATION CEN". `whole`: the archive's name of the same home."""
    return whole if whole.upper().startswith(name.upper()) and whole[len(name) :][:1].isalpha() else name


def with_phone(old_homes):
    """{phone: the archive's homes that have it and a point someone put there on a satellite picture}."""
    addresses = collections.defaultdict(set)
    for old in old_homes:
        addresses[at(old)].add(old["ADDRESS"])
    found = collections.defaultdict(list)
    for old in old_homes:
        # Many addresses on one point: the middle of a town.
        if old["STATUS"] == "OPEN" and (old["VAL_METHOD"] or "").startswith("IMAGERY") and len(addresses[at(old)]) < 3:
            found[digits(old["TELEPHONE"])].append(old)
    return found


def by_phone(row, old_by_phone, zips):
    """
    The archive's entry of a nursing home whose address nobody can look up: "BUILDING #1", "FIRST & EMMERT STREET",
    "2001Health Street". It has the same phone in the same ZIP code or town, and a name like it or the address written the
    same way. Where both have a street and a number and they are others, the home has moved: then it is no help.
    """
    letters = lambda text: re.sub(r"[^A-Z0-9]", "", capitals(text))  # noqa: E731
    phone, code, here = digits(row["Telephone Number"]), row["ZIP Code"][:5].zfill(5), street(address_of(row))
    homes = []
    for old in old_by_phone.get(phone, ()) if len(phone) == 10 else ():
        written = letters(old["ADDRESS"]) == letters(address_of(row))
        if old["state"] != row["State"] or old["zip"] != code and old["town"] != town(row["City/Town"]):
            continue
        if not written and (alike(row["Provider Name"], old["NAME"]) < 0.6 or here and old["at"] and not (same_street(here, old["at"]) or close_street(here, old["at"]))):
            continue
        homes.append(old)
    middle, reach = zips.get(code, (None, 0))
    if len(groups([Point("archive", *at(old)) for old in homes])) != 1 or not middle or metres(at(homes[0]), middle) > reach * 1.6 + 2000:
        return None
    return homes[0]


def nursing_homes(lists, overture_at, whole, left):
    old_at = by([old for old in lists.old_homes if old["STATUS"] == "OPEN"], "state", "number")
    old_by_phone = with_phone(lists.old_homes)
    for row in lists.nursing:
        name, address, code, state = row["Provider Name"], address_of(row), row["ZIP Code"][:5].zfill(5), row["State"]
        here, place, number = street(address), town(row["City/Town"]), row["CMS Certification Number (CCN)"]
        medicare = Point("medicare", *own) if (own := own_point(row)) else None
        points = [medicare] if medicare else []
        if here:
            for old in old_at[state, here.number]:
                same = same_street(here, old["at"]) or close_street(here, old["at"]) and alike(name, old["NAME"]) >= 0.5
                if same and (old["zip"] == code or old["town"] == place) and old["VAL_METHOD"] != "GEOCODE":
                    points.append(Point("archive", *at(old)))
            for one in overture_at[state, here.number]:
                if (one["zip"] == code or one["town"] == place) and same_street(here, one["at"]) and alike(name, one["name"]) >= 0.3:
                    points.append(overture_point(one))
        points += lists.exact_points(address, code)
        if not points and (known := by_phone(row, old_by_phone, lists.zips)):
            points = [Point("archive", *at(known))]
            name = uncut(name, known["NAME"])
        if not points:
            left.put("no point for its address", id=number, name=name, address=f"{address}; {code}; {row['City/Town']}, {state}")
            continue
        found = groups(points)
        best = found[0]
        # Medicare's own point stands unless others agree with each other on another place.
        if medicare and medicare not in best:
            own = next(group for group in found if medicare in group)
            best = own if score(best) <= score(own) else best
        if len(best) == 1 and lists.elsewhere(address, code, best[0]):
            left.put(ELSEWHERE, id=number, name=name, address=f"{address}; {code}; {row['City/Town']}, {state}")
            continue
        point = min(best, key=lambda point: ("archive", "overture", "address", "medicare").index(point.source))
        yield dict(
            id="cms-" + number, name=care_name(whole(name)), state=state, lon=point.lon, lat=point.lat, at=here, zip=code, beds=0,
            source="medicare", year=int(row["Processing Date"][:4]), point=whose(point),
        )  # fmt: skip


def assisted_living(lists, overture_at, whole, left):
    rows, closed = [], Closed([one for one in lists.places if IS_CARE.fullmatch(one["kind"])])
    for row in lists.old_homes:
        if why := not_a_home(row):
            left["assisted living: " + why] += 1
        else:
            rows.append(row)
    spot = lambda row: (round(row["lon"], 5), round(row["lat"], 5))  # noqa: E731
    addresses = collections.defaultdict(set)
    for row in rows:
        addresses[spot(row)].add((row["at"].number, row["at"].name) if row["at"] else row["ADDRESS"])
    for row in rows:
        if row["STATUS"] != "OPEN":
            left["closed in the archived list"] += 1
            continue
        code, here, point = row["zip"], row["at"], Point("archive", *at(row))
        others = lists.exact_points(row["ADDRESS"], code) if code else []
        votes = 1
        if here:
            for one in overture_at[row["state"], here.number]:
                if (one["zip"] == code or one["town"] == row["town"]) and same_street(here, one["at"]):
                    others.append(overture_point(one))
        middle, reach = lists.zips.get(code, (None, 0))
        why = None
        if any(metres(point[1:3], other[1:3]) <= AGREE for other in others):
            votes = 2
        elif others:
            # Its own point is wrong. The others count if they agree, and if there is a second one or the ZIP code fits.
            found = groups(others)
            first = found[0][0]
            votes = len({other.source for other in others})
            if len(found) == 1 and (votes == 2 or middle and metres(first[1:3], middle) <= reach * 1.6 + 2000):
                point = first
            else:
                why = "assisted living: the lists disagree about the place"
        elif len(addresses[spot(row)]) >= 3:
            why = "assisted living: many addresses on one point, the middle of a town"
        elif middle and metres(point[1:3], middle) > reach * 2 + 8000:
            why = "assisted living: point far outside its ZIP code"
        elif middle and metres(point[1:3], middle) < 30:
            why = "assisted living: point is the middle of the ZIP code"
        if not why and votes == 1 and lists.elsewhere(row["ADDRESS"], code, point):
            why = f"assisted living: {ELSEWHERE}"
        if row["ID"] in CLOSED_HOMES:
            why = "assisted living: closed, by hand"
        about = dict(id=row["ID"], name=row["NAME"], address=f"{row['ADDRESS']}; {code}; {row['CITY']}, {row['state']}")
        if why:
            left.put(why, **about)
            continue
        if closed.has(row["NAME"], point[1:3]):
            left.look.append({"why": MARKED, **about})
        year = int(row["SOURCEDATE"][-4:]) if row["SOURCEDATE"] else 2023
        yield dict(
            id="archive-" + row["ID"], name=care_name(without_county(row, whole(row["NAME"]))), state=row["state"], lon=point.lon, lat=point.lat,
            at=here, zip=code, beds=row["BEDS"] or 0, source="hifld-archive", year=year, point=whose(point),
        )  # fmt: skip


def bare(name):
    """What is left of a name to compare: MILLER'S GRANT, THE LUTHERAN VILLAGE AT -> GRANT LUTHERAN MILLER VILLAGE. Numbers stay."""
    words = [re.sub(r"(?<=\w\w\w)S$", "", word) for word in plain(name).split()]
    return " ".join(sorted({*words} - {"THE", "LLC", "INC", "LP", "LTD", "CORP", "CO", "AT", "OF", "AND", "A"}))


def one_each(homes, left):
    """A home once: the same address, or the same name, more or less, close by. Medicare's entry wins, then the newest."""
    homes = sorted(homes, key=lambda home: (home["source"] != "medicare", -home["year"], -home["beds"], home["id"]))
    near, taken = Near(homes, at), set()
    for home in homes:
        if home["id"] in taken:
            left["the same as another"] += 1
            continue
        taken.add(home["id"])
        yield home
        for away, other in near.within(at(home), 600):
            same = home["zip"] == other["zip"] and same_street(home["at"], other["at"])
            # "Bethel Menasha II" and "III" are two houses.
            numbers = [re.findall(r"\b(?:\d+|[IVX]+)\b", plain(one["name"])) for one in (home, other)]
            alike_enough = alike(home["name"], other["name"]) >= 0.75 and numbers[0] == numbers[1] or bare(home["name"]) == bare(other["name"])
            if same == 2 or same == 1 and away <= 300 or away <= 250 and alike_enough:
                taken.add(other["id"])


def addresses(lists):
    """What `read` wants to have looked up."""
    wanted = [(address_of(row), row["ZIP Code"][:5].zfill(5), own_point(row)) for row in lists.nursing]
    wanted += [(row["ADDRESS"], row["zip"], at(row)) for row in lists.old_homes if not not_a_home(row)]
    return wanted


def read(lists, left):
    overture_at = by([one for one in lists.places if IS_CARE.fullmatch(one["kind"])], "state", "number")
    whole = whole_names(lists)
    homes = [*nursing_homes(lists, overture_at, whole, left), *assisted_living(lists, overture_at, whole, left)]
    return [{key: home[key] for key in ("id", "name", "lat", "lon", "state", "source", "year", "point")} for home in one_each(homes, left)]
