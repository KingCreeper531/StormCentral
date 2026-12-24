"""
What hospitals and care homes are made from: Medicare's lists (data.cms.gov), and what other lists know about an address.

Medicare gives hospitals no point, and nursing homes often a rough one. So every address is looked up in the archived list
of Homeland Security, in Overture's places and in its address points, and the lists vote. A point only counts when it
belongs to the street address. The middle of a ZIP code or of a town is never used.
"""
import collections
import json
import math
import re
import sys

from . import overture
from .addresses import capitals, joined, same_street, street
from .near import metres
from .net import fetch, member, table
from .parks import ARCHIVE, archived

CMS = "https://data.cms.gov"
ZIP_CODES = "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_Gaz_zcta_national.zip"
# How much a list's word counts about where something is.
WEIGHT = {"archive": 3, "medicare": 2, "overture": 2, "address": 2, "births": 1, "picture": 1}
# Points this close to each other mean the same place.
AGREE = 400

# `origin`: whose point it is, when the source has them from others.
Point = collections.namedtuple("Point", "source lon lat how origin", defaults=("", ""))


def at(thing):
    return thing["lon"], thing["lat"]


def whose(point):
    return ": ".join(filter(None, (point.source, point.origin)))


def overture_point(place, how=""):
    return Point("overture", *at(place), how, "; ".join(place["origins"]))


def town(name):
    name = re.sub(r"[^A-Z ]", "", capitals(name))
    for long, short in (("FORT", "FT"), ("MOUNT", "MT"), ("SAINT", "ST")):
        name = re.sub(rf"\b{long}\b", short, name)
    return name.replace(" ", "")


def digits(phone):
    return re.sub(r"\D", "", phone or "")[-10:]


def by(things, *keys):
    """{(key, ...): the things that have it}, without those that have no street when a house number is asked for."""
    found = collections.defaultdict(list)
    for thing in things:
        if "number" not in keys or thing["at"]:
            found[tuple(thing["at"].number if key == "number" else thing[key] for key in keys)].append(thing)
    return found


def score(points):
    """Each list has one vote, however many points it gives."""
    return sum(WEIGHT[source] for source in {point.source for point in points})


def groups(points):
    """The points in groups that lie close together, the one with the most votes first."""
    found = []
    for point in points:
        group = next((group for group in found if any(metres(point[1:3], other[1:3]) <= AGREE for other in group)), None)
        if group is None:
            found.append([point])
        else:
            group.append(point)
    return sorted(found, key=lambda group: (-score(group), -len(group)))


class Lists:
    """Everything that is read, once for both kinds."""

    def __init__(self, work, release=None):
        self.work = work
        catalog = json.loads(fetch(CMS + "/data.json"))["dataset"]
        self.hospitals = self.provider_data("Medicare hospitals", "xubh-q36u")
        self.nursing = self.provider_data("Medicare nursing homes", "4pq5-n9py")
        self.enrolled, more = self.edition(catalog, "Hospital Enrollments", "Medicare hospital enrollments")
        extra = next(file for file in json.loads(fetch(more))["data"] if "Additional Addresses" in file["name"])
        self.enrolled_too = self.csv("Medicare hospital enrollments, more addresses", extra["downloadURL"], self.enrolled_on)
        self.services, _ = self.edition(catalog, "Provider of Services File - Quality Improvement and Evaluation System", "Medicare provider of services")

        self.zips = {}
        for row in table(member(work.save(ZIP_CODES), ".txt"), delimiter="\t"):
            row = {key.strip(): value.strip() for key, value in row.items()}
            # The middle, and how far the ZIP code would reach if it were a circle.
            self.zips[row["GEOID"]] = (float(row["INTPTLONG"]), float(row["INTPTLAT"])), math.sqrt(float(row["ALAND"]) / math.pi)
        self.old_hospitals = self.archive("hospitals", "Archived hospitals")
        self.old_homes = self.archive("nursing-homes", "Archived nursing and assisted living homes")

        release = release or overture.newest()
        self.folder = work.folder / f"overture-{release}"
        self.folder.mkdir(exist_ok=True)
        self.release = release
        self.places = overture.places(self.folder, release)
        work.rows("Overture places, hospitals and care", len(self.places), release)
        for place in self.places:
            place["at"], place["town"] = street(place["street"]), town(place["town"])
        self.grounds = overture.grounds(self.folder, release)
        work.rows("Overture hospital grounds", len(self.grounds), release)
        self.exact, self.only_to_check = {}, {}

    def csv(self, source, url, edition, encoding="utf-8-sig"):
        with self.work.save(url).open("rb") as file:
            rows = list(table(file, encoding))
        self.work.rows(source, len(rows), edition, url)
        return rows

    def provider_data(self, source, number):
        about = json.loads(fetch(f"{CMS}/provider-data/api/1/metastore/schemas/dataset/items/{number}"))
        return self.csv(source, about["distribution"][0]["downloadURL"], about["modified"])

    def edition(self, catalog, title, source):
        """The newest edition of a list that has a title with a date for each: its rows, and where its other files are."""
        found = []
        for dataset in catalog:
            name, _, day = dataset["title"].rpartition(" : ")
            if name == title and re.fullmatch(r"\d{4}-\d\d-\d\d", day):
                found += [(day, file["downloadURL"], file.get("resourcesAPI")) for file in dataset["distribution"] if file.get("mediaType") == "text/csv"]
        if not found:
            sys.exit(f'{CMS}/data.json has no "{title}" any more')
        day, url, more = max(found)
        self.enrolled_on = day
        return self.csv(source, url, day, "latin-1" if "services" in source else "utf-8-sig"), more

    def archive(self, folder, source):
        import pyarrow.parquet as parquet

        rows = [row for file in archived(self.work, folder, source) for row in parquet.read_table(file).to_pylist()]
        for row in rows:
            row["lon"], row["lat"] = overture.point(row.pop("geometry"))
            row["at"], row["zip"], row["town"], row["state"] = street(row["ADDRESS"]), (row["ZIP"] or "")[:5], town(row["CITY"]), row["STATE"]
        self.work.rows(source, len(rows), "archived in 2025", ARCHIVE + f"seerai/hifld/{folder}/")
        return rows

    def look_up(self, wanted):
        """Gets the exact points of addresses: (address, ZIP code, a point near it or None) each."""
        asked = []
        for address, code, about in wanted:
            if found := street(address):
                asked += [(found, code, near) for near in {about, self.zips.get(code, (None,))[0]} - {None}]
        for number, name, code, *point in overture.addresses(self.folder, self.release, asked):
            kept = self.exact if overture.free(point[-1].split("; ")) else self.only_to_check
            kept.setdefault((number, name, code), []).append(point)

    def elsewhere(self, address, code, point):
        """Whether a list whose points we can't use has the address in another place: then ours is likely wrong."""
        theirs = self.exact_points(address, code, self.only_to_check)
        return bool(theirs) and all(metres(point[1:3], one[1:3]) > AGREE for one in theirs)

    def exact_points(self, address, code, known=None):
        """Where Overture has exactly this address."""
        asked = street(address)
        if not asked:
            return []
        found, middle = [], self.zips.get(code)
        for directions, kind, there, lon, lat, origin in (self.exact if known is None else known).get((asked.number, joined(asked.name), code), ()):
            sure = same_street(asked, asked._replace(directions=directions, kind=kind))
            # Without a ZIP code of its own it has to be in or near the right one.
            if sure and (there == code if there else middle and metres((lon, lat), middle[0]) <= middle[1] * 1.6 + 2000):
                found.append((sure, Point("address", lon, lat, origin=origin)))
        best = max((sure for sure, _ in found), default=0)
        return [point for sure, point in found if sure == best]
