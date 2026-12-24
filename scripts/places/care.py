"""
Nursing homes that Medicare lists now, and assisted living homes, which no newer national list has than the archived one
of Homeland Security (rows of 2020 to 2023).
"""
import collections
import re

from .addresses import alike, close_street, same_street, street
from .medicare import AGREE, Point, at, by, groups, overture_point, score, town, whose
from .names import care_name
from .near import Near, metres

ELSEWHERE = "one list has the place, and one we can only check with has the address elsewhere"
IS_CARE = re.compile(r"nursing|assisted_living_facility|retirement_home|senior_citizen_service|memory_care_facility|rehabilitation_center|hospital")


def without_county(row):
    """In Oklahoma the archive wrote the county behind the name: "WICKSHIRE OKLAHOMA CITY CLEVELAND"."""
    name = (row["NAME"] or "").strip()
    if row["state"] != "OK":
        return name
    # Some have the name of another county.
    counties = {(row["COUNTY"] or "OKLAHOMA").strip().upper(), "OKLAHOMA", "LEFLORE", "NOBLE", "GREER", "OSAGE", "OTTAWA", "TILLMAN"}
    return re.sub(rf"(?<! OF)(?<! AT)(?<! THE)(?<!-) ({'|'.join(map(re.escape, counties))})$", "", name, flags=re.I).rstrip(" ,-")


def own_point(row):
    """Medicare's point of a nursing home. Footnote 22: it has no address it could look up."""
    return (float(row["Longitude"]), float(row["Latitude"])) if row["Geocoding Footnote"] != "22" and row["Latitude"] else None


def nursing_homes(lists, overture_at, left):
    old_at = by([old for old in lists.old_homes if old["STATUS"] == "OPEN"], "state", "number")
    for row in lists.nursing:
        name, address, code, state = row["Provider Name"], row["Provider Address"], row["ZIP Code"][:5].zfill(5), row["State"]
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
            id="cms-" + number, name=care_name(name), lon=point.lon, lat=point.lat, at=here, zip=code, beds=0,
            source="medicare", year=int(row["Processing Date"][:4]), point=whose(point),
        )  # fmt: skip


def assisted_living(lists, overture_at, left):
    rows = [row for row in lists.old_homes if row["TYPE"] != "NURSING HOME"]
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
        if why:
            left.put(why, id=row["ID"], name=row["NAME"], address=f"{row['ADDRESS']}; {code}; {row['CITY']}, {row['state']}")
            continue
        year = int(row["SOURCEDATE"][-4:]) if row["SOURCEDATE"] else 2023
        yield dict(
            id="archive-" + row["ID"], name=care_name(without_county(row)), lon=point.lon, lat=point.lat, at=here, zip=code, beds=row["BEDS"] or 0,
            source="hifld-archive", year=year, point=whose(point),
        )  # fmt: skip


def one_each(homes, left):
    """A home once: the same address, or nearly the same name within 250 m. Medicare's entry wins, then the newest."""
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
            if same == 2 or same == 1 and away <= 300 or away <= 250 and alike(home["name"], other["name"]) >= 0.75:
                taken.add(other["id"])


def addresses(lists):
    """What `read` wants to have looked up."""
    wanted = [(row["Provider Address"], row["ZIP Code"][:5].zfill(5), own_point(row)) for row in lists.nursing]
    wanted += [(row["ADDRESS"], row["zip"], at(row)) for row in lists.old_homes if row["TYPE"] != "NURSING HOME"]
    return wanted


def read(lists, left):
    overture_at = by([one for one in lists.places if IS_CARE.fullmatch(one["kind"])], "state", "number")
    homes = [*nursing_homes(lists, overture_at, left), *assisted_living(lists, overture_at, left)]
    return [{key: home[key] for key in ("id", "name", "lat", "lon", "source", "year", "point")} for home in one_each(homes, left)]
