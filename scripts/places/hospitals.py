"""
Hospitals with beds for everybody: general, critical access, children's, women's, veterans' and military ones that
Medicare lists now and has not ended. Rural emergency hospitals, with an emergency room day and night and no beds, are a
kind of their own. A hospital is there once, whatever its names, and two hospitals side by side are two.
by_hand.py has what a person decided.
"""
import collections
import math
import re

from . import by_hand
from .addresses import alike, capitals, close_street, name_words, same_street, street, weight
from .medicare import AGREE, Point, at, by, digits, groups, overture_point, score, town, whose
from .names import Ends, care_name
from .near import DEGREE, Near, metres

KINDS = {
    "Acute Care Hospitals": "general",
    "Critical Access Hospitals": "critical access",
    "Childrens": "children",
    "Acute Care - Veterans Administration": "veterans",
    "Acute Care - Department of Defense": "military",
    "Rural Emergency Hospital": "rural emergency",
}
# What the enrollment file calls the ones that aren't simply a hospital.
ENROLLED_AS = {
    "PART A PROVIDER - CRITICAL ACCESS HOSPITAL": "critical access",
    "PART A PROVIDER - RURAL EMERGENCY HOSPITAL (REH)": "rural emergency",
}
# By their name, unless they are the Sacred Heart kind or have births.
ONE_SPECIALTY = re.compile(
    r"SURGICAL|SURGERY|ORTHOP|SPINE|SPINAL|\bJOINT\b|\bHEART\b|CARDIO|VASCULAR|\bEYE\b|CANCER|ONCOLOG|REHAB|\bSPECIALTY|SPECIAL SURGERY|RECOVERY|HOSPICE|DEVELOPMENTAL|INFECTIOUS|TREATMENT|GERIATRIC|EXTENDED CARE|PSYCHIATRIC|BEHAVIORAL"
)
SAINTLY = re.compile(r"SACRED HEART|HEART OF|IMMACULATE HEART")
# Tribal and Indian Health Service hospitals aren't in the enrollment file.
TRIBAL = re.compile(r"INDIAN|\bPHS\b|P H S|CHOCTAW|CHEROKEE|HOPI|NAVAJO|ZUNI|KAYENTA|CHINLE|SELLS|CREEK NATION|COUNCIL OAK|YUKON KUSKOKWIM")
# Overture's kinds of places that may be a hospital.
IS_HOSPITAL = re.compile(r"(childrens_|general_|specialty_|veterans_)?hospital|emergency_department|medical_center")

# Two entries this close may be one hospital, in metres. Further apart, only the same address says so.
BESIDE = 300
# Words that only tell which building of a hospital it is.
BUILDING = re.compile(
    r"\b(CAMPUS|BUILDING|BLDG|PAVILION|TOWER|WING|ANNEX|DIVISION|DEPARTMENT|DEPT|EMERGENCY|ROOM|INPATIENT|OUTPATIENT|MAIN|NORTH|SOUTH|EAST|WEST)\b"
)

# What Medicare's list shortens.
SHORT = {"CEN": "CENTER", "CTR": "CENTER", "GEN": "GENERAL", "HLTH": "HEALTH", "HLTHCARE": "HEALTHCARE", "HOSP": "HOSPITAL", "HOSPS": "HOSPITALS"}
SHORT |= {"MED": "MEDICAL", "MEM": "MEMORIAL", "REG": "REGIONAL", "SYSTM": "SYSTEM", "UNIV": "UNIVERSITY"}

Address = collections.namedtuple("Address", "street zip city what")


def one_specialty(name):
    return ONE_SPECIALTY.search(name) and not SAINTLY.search(name)


def number_of(row):
    """Medicare's number of a hospital. 200039A and 330027001 are parts of 200039 and 330027."""
    return row["CCN"].strip()[:6].zfill(6)


def enrolled_as(rows):
    """The kind of a hospital by the words of the enrollment file. Its number says nothing: the numbers of a kind run out, and go on elsewhere."""
    kinds = [ENROLLED_AS[row["PROVIDER TYPE TEXT"]] for row in rows if row["PROVIDER TYPE TEXT"] in ENROLLED_AS]
    return kinds[0] if kinds else None


def address_of(row, what="main"):
    return Address(row["ADDRESS LINE 1"], row["ZIP CODE"][:5], row["CITY"], what)


class Medicare:
    """Every hospital Medicare lists. `out` says why one isn't in ours."""

    def __init__(self, lists):
        self.enrolled, self.by_enrollment = collections.defaultdict(list), {}
        for row in lists.enrolled:
            self.enrolled[number_of(row)].append(row)
            self.by_enrollment[row["ENROLLMENT ID"]] = row
        self.services = {row["PRVDR_NUM"].strip().zfill(6): row for row in lists.services}
        self.at_address = collections.defaultdict(list)
        for row in lists.enrolled + lists.enrolled_too:
            if found := street(row["ADDRESS LINE 1"]):
                self.at_address[row["STATE"], found.number].append(found)
        self.typed = {row["Facility ID"]: KINDS.get(row["Hospital Type"]) for row in lists.hospitals}
        self.hospitals = [self.listed(row) for row in lists.hospitals]
        self.hospitals += self.newer()
        for hospital in self.hospitals:
            if hospital["id"] in by_hand.MOVED:
                hospital["name"], there = by_hand.MOVED[hospital["id"]]
                hospital["names"] = [hospital["name"]]
                hospital["addresses"] = [address for address in hospital["addresses"] if same_street(street(address.street), street(there))]
                _, hospital["zip"], hospital["city"], _ = hospital["addresses"][0]

    def listed(self, row):
        number, code = row["Facility ID"], row["ZIP Code"][:5].zfill(5)
        enrolled, service = self.enrolled.get(number, []), self.services.get(number, {})
        hospital = dict(
            id=number, numbers={number}, name=row["Facility Name"].strip(), kind=KINDS.get(row["Hospital Type"]), city=row["City/Town"], state=row["State"], zip=code,
            phone=digits(row["Telephone Number"]), beds=int(service.get("BED_CNT") or 0),
            addresses=[Address(row["Address"], code, row["City/Town"], "list")], names=[row["Facility Name"]],
        )  # fmt: skip
        for one in enrolled:
            hospital["addresses"].append(address_of(one, "main" if one["PRACTICE LOCATION TYPE"].startswith("MAIN") else "enrolled"))
            hospital["names"] += [name for name in (one["DOING BUSINESS AS NAME"], one["ORGANIZATION NAME"]) if name]
        hospital["out"] = self.why_not(hospital, row, enrolled, service)
        return hospital

    def why_not(self, hospital, row, enrolled, service):
        number, kind, name = hospital["id"], hospital["kind"], row["Facility Name"].upper()
        ended, successor = service.get("PGM_TRMNTN_CD", "00"), (service.get("CROSS_REF_PROVIDER_NUMBER") or "").strip()
        births = service.get("OB_SRVC_CD") in ("1", "2", "3")
        if not kind:
            return "other kind: " + row["Hospital Type"]
        if number in by_hand.NOT_GENERAL:
            return "one specialty: " + by_hand.NOT_GENERAL[number]
        if kind == "general" and not births:
            if number not in by_hand.GENERAL_ANYWAY and one_specialty(name):
                return "one specialty, by its name"
            says_so = any(one["SUBGROUP - SPECIALTY HOSPITAL"] == "Y" for one in enrolled)
            small = hospital["beds"] <= 30 and re.match("Prop|Phys", row["Hospital Ownership"])
            if says_so and (small or row["Emergency Services"] != "Yes"):
                return "one specialty, by its enrollment"
        if number in by_hand.CLOSED:
            return "closed, by the news"
        if kind in ("veterans", "military"):
            return None  # these don't enroll
        if ended == "07" and not successor and kind == "general":
            return "changed to another kind"
        if enrolled and (ended == "00" or ended == "07" and not successor):
            return None
        if ended == "07" and successor and self.runs(successor):
            # The same hospital with a new number, and often of another kind now.
            now = self.enrolled.get(successor, [])
            hospital["numbers"].add(successor)
            hospital["kind"] = enrolled_as(now) or self.typed.get(successor) or kind
            for one in now:
                hospital["addresses"].append(address_of(one))
                hospital["names"].append(one["DOING BUSINESS AS NAME"])
            return None
        if ended != "00":
            return "ended"
        if re.search("Tribal|Federal", row["Hospital Ownership"]) or TRIBAL.search(name):
            return None
        # It may work under another hospital's number.
        here = street(row["Address"])
        if here and any(same_street(here, there) for there in self.at_address[hospital["state"], here.number]):
            return None
        return "not in the enrollment file any more"

    def runs(self, number):
        return number in self.enrolled or self.services.get(number, {}).get("PGM_TRMNTN_CD") == "00"

    def newer(self):
        """Hospitals that began after the list was made: enrolled, running, and with an emergency room."""
        known = {hospital["id"] for hospital in self.hospitals}
        known |= {(self.services.get(number, {}).get("CROSS_REF_PROVIDER_NUMBER") or "").strip() for number in known}
        for number, enrolled in sorted(self.enrolled.items()):
            service, kind = self.services.get(number, {}), enrolled_as(enrolled)
            if number not in by_hand.NEW_NUMBER:
                if number in known or number in by_hand.NOT_GENERAL or number in by_hand.CLOSED:
                    continue
                if kind == "rural emergency":
                    # The file of services may not have it yet.
                    if service.get("PGM_TRMNTN_CD", "00") != "00":
                        continue
                elif service.get("PGM_TRMNTN_CD") != "00" or service["DCTD_ER_SRVC_CD"] == "0":
                    continue
                # The file calls long term, psychiatric and other hospitals of one kind simply hospitals too.
                if not kind and not re.fullmatch(r"\d\d0[0-8]\d\d", number):
                    continue
            else:
                service = {}
            first = enrolled[0]
            name = first["DOING BUSINESS AS NAME"] if first["DOING BUSINESS AS NAME"] not in ("", "N/A") else first["ORGANIZATION NAME"]
            yield dict(
                id=number, numbers={number}, name=name, kind=kind or "general", city=first["CITY"], state=first["STATE"],
                zip=first["ZIP CODE"][:5], phone=digits(service.get("PHNE_NUM")), beds=int(service.get("BED_CNT") or 0),
                addresses=[address_of(one) for one in enrolled], names=[name] + [one["ORGANIZATION NAME"] for one in enrolled], out=None,
            )  # fmt: skip


class Signs:
    """What others show at a point today: hospital grounds on OpenStreetMap, places in Overture."""

    def __init__(self, lists):
        hospitals = [place for place in lists.places if IS_HOSPITAL.fullmatch(place["kind"])]
        self.open = Near([place for place in hospitals if place["status"] != "permanently_closed"], at)
        self.shut = Near([place for place in hospitals if place["status"] == "permanently_closed"], at)
        self.urgent = Near([place for place in lists.places if place["kind"] in ("hospital", "emergency_department", "emergency_or_urgent_care_facility")], at)
        self.grounds = Near(lists.grounds, lambda ground: ((ground["box"][0] + ground["box"][2]) / 2, (ground["box"][1] + ground["box"][3]) / 2))

    def at(self, point, names):
        # On the grounds, or at most 150 m beside them.
        north = 150 / DEGREE
        grounds = []
        for _, ground in self.grounds.within(point, 1200):
            west, south, east, top = ground["box"]
            wide = north / max(0.2, math.cos(math.radians(point[1])))
            if west - wide <= point[0] <= east + wide and south - north <= point[1] <= top + north:
                grounds.append(ground)
        near = [(max(alike(name, place["name"]) for name in names), place) for _, place in self.open.within(point, 500)]
        shut = sum(max(alike(name, place["name"]) for name in names) >= 0.7 for _, place in self.shut.within(point, 300))
        return dict(
            # More closed than open ones of this name.
            shut=shut > 0 and shut >= sum(like >= 0.7 for like, _ in near),
            grounds=bool(grounds),
            emergency=any(ground["emergency"] for ground in grounds),
            on_map=max((alike(name, ground["name"]) for ground in grounds for name in names), default=0),
            listed=max((like for like, _ in near), default=0),
            sure=round(max((place["sure"] for like, place in near if like >= 0.5), default=0), 2),
        )


class Finder:
    """Finds the point of a hospital."""

    def __init__(self, lists, signs):
        self.lists, self.signs = lists, signs
        self.old_by_number, self.old_by_town = by(lists.old_hospitals, "state", "number"), by(lists.old_hospitals, "state", "town")
        hospitals = [place for place in lists.places if IS_HOSPITAL.fullmatch(place["kind"]) and place["status"] in (None, "open")]
        self.by_number, self.by_town = by(hospitals, "state", "number"), by(hospitals, "state", "town")

    def by_address(self, hospital):
        points, state = [], hospital["state"]
        like = lambda name: max(alike(own, name) for own in hospital["names"])  # noqa: E731
        for address in hospital["addresses"]:
            here = street(address.street)
            if not here:
                continue
            code, place = address.zip, town(address.city)
            for old in self.old_by_number[state, here.number]:
                close = old["zip"] == code or old["town"] == place or old["zip"][:3] == code[:3] and like(old["NAME"]) >= 0.6
                if close and (same_street(here, old["at"]) or close_street(here, old["at"]) and like(old["NAME"]) >= 0.5):
                    points.append(Point("archive", *at(old), address.what))
            for one in self.by_number[state, here.number]:
                if one["zip"] == code or one["town"] == place:
                    if same_street(here, one["at"]) and like(one["name"]) >= 0.3 or close_street(here, one["at"]) and like(one["name"]) >= 0.6:
                        points.append(overture_point(one, address.what))
            points += [point._replace(how=address.what) for point in self.lists.exact_points(address.street, code)]
        return points

    def by_name(self, hospital):
        """When no list has the address: the same name and town, and the same phone or the same written address."""
        points, first = [], hospital["addresses"][0]
        key = hospital["state"], town(first.city)
        like = lambda name: max(alike(own, name) for own in hospital["names"])  # noqa: E731
        letters = lambda text: re.sub(r"[^A-Z0-9]", "", capitals(text))  # noqa: E731
        # With a street, the old phone number may lead to the old building: then others must show the hospital there.
        no_street = not any(street(address.street) for address in hospital["addresses"])
        for old in self.old_by_town[key]:
            same = letters(old["ADDRESS"]) == letters(first.street)
            if like(old["NAME"]) >= 0.6 and (same or digits(old["TELEPHONE"]) == hospital["phone"]):
                signs = self.signs.at(at(old), hospital["names"])
                if same or no_street or signs["on_map"] >= 0.6 or signs["listed"] >= 0.6 and signs["sure"] >= 0.9:
                    points.append(Point("archive", *at(old)))
        for one in self.by_town[key]:
            if like(one["name"]) >= 0.8 and digits(one["phone"]) == hospital["phone"]:
                points.append(overture_point(one))
        if points:
            return points
        # The same name and town, and OpenStreetMap has hospital grounds of that name right there.
        there = [Point("archive", *at(old), old["NAME"]) for old in self.old_by_town[key] if old["STATUS"] == "OPEN"]
        there += [overture_point(one, one["name"]) for one in self.by_town[key] if one["sure"] >= 0.9]
        return [point for point in there if like(point.how) >= 0.7 and self.signs.at(point[1:3], hospital["names"])["on_map"] >= 0.6]

    def far_off(self, point, points, hospital):
        """A point far outside all of the hospital's ZIP codes that no other list confirms is a mistake of its list."""
        codes = [self.lists.zips[address.zip] for address in hospital["addresses"] if address.zip in self.lists.zips]
        most = 40_000 if point.source == "archive" else 12_000
        if not codes or min(metres(point[1:3], middle) - 2 * reach for middle, reach in codes) <= most:
            return False
        return not any(other.source != point.source and metres(other[1:3], point[1:3]) <= AGREE for other in points)

    def find(self, hospital):
        """Its point, or None."""
        if hospital["id"] in by_hand.POINTS:
            source, lat, lon = by_hand.POINTS[hospital["id"]]
            return Point(source, lon, lat, origin="by hand")
        points = self.by_address(hospital) or self.by_name(hospital)
        points = [point for point in points if not self.far_off(point, points, hospital)]
        found = groups(points)
        if not found:
            return None
        if len(found) > 1:
            # Two places: the one where others show this hospital wins, then Medicare's main address.
            def rank(group):
                any_name, own_name = (self.signs.at(group[0][1:3], names) for names in (hospital["names"], [hospital["name"]]))
                shown = (any_name["on_map"] >= 0.5) + (any_name["listed"] >= 0.5 and any_name["sure"] >= 0.8)
                shown += (own_name["on_map"] >= 0.7) + (own_name["listed"] >= 0.7) - any_name["shut"]
                return shown, score(group) + any(point.how == "main" for point in group)

            found.sort(key=rank, reverse=True)
        best = min(found[0], key=lambda point: ("archive", "overture", "address").index(point.source))
        if best.source != "address":
            return best
        # Several doors: the middle of them.
        doors = [point for point in found[0] if point.source == "address"]
        middle = (sum(point[i] for point in doors) / len(doors) for i in (1, 2))
        return Point("address", *middle, origin="; ".join(sorted({point.origin for point in doors})))


def one_name(a, b):
    """Nearly the same name, or the same one and which building it is. "Memorial Hospital" and "Memorial Children's Hospital" are two."""
    a, b = (name_words(BUILDING.sub(" ", capitals(name))) for name in (a, b))
    return weight(a & b) >= 0.8 * max(weight(a), weight(b)) > 0


def same_hospital(one, other, away):
    """
    Whether two entries mean the same hospital: they share Medicare's number or the address, or have nearly the same name,
    and are close. In a medical district another hospital may stand wall to wall, with a number and a door of its own.
    """
    same = same_street(*(street(site["addresses"][0].street) for site in (one, other)))
    if away > BESIDE:
        # The lists' points of one address may lie further apart than that.
        return same == 2 and one["zip"] == other["zip"] and away <= 2000
    # A big hospital may have a ZIP code of its own, beside the one of its street.
    return same > 0 or bool(one["numbers"] & other["numbers"]) or one_name(one["name"], other["name"])


def enrolled_addresses(lists, medicare):
    """[(street, Medicare's row, the enrollment it belongs to)] for the hospitals with beds that Medicare pays now."""
    # The other sites of a rural emergency hospital are no hospitals.
    running = {number for hospital in medicare.hospitals if not hospital["out"] and hospital["kind"] != "rural emergency" for number in hospital["numbers"]}
    found = []
    for row in lists.enrolled_too + [row for rows in medicare.enrolled.values() for row in rows]:
        here, owner = street(row["ADDRESS LINE 1"]), medicare.by_enrollment.get(row["ENROLLMENT ID"])
        if here and owner and number_of(owner) in running:
            found.append((here, row, owner))
    return found


def second_sites(lists, medicare, signs, sites, left):
    """
    Hospitals that share a Medicare number with another one (NewYork-Presbyterian has eight). The archived list has most of
    them, but doesn't know which are still open. So one is in only if Medicare's enrollment files have its address today,
    OpenStreetMap has grounds of that name with an emergency room, and so has Overture; or if a person checked it.
    unknown() tells which ones a person should check.
    """
    listed = Near(sites, at)
    enrolled = collections.defaultdict(list)
    for here, row, owner in enrolled_addresses(lists, medicare):
        enrolled[row["STATE"], here.number].append((here, row["ZIP CODE"][:5], town(row["CITY"]), number_of(owner), owner["DOING BUSINESS AS NAME"] or owner["ORGANIZATION NAME"]))
    # The address in the hospital list, when the number's point is at another site.
    for hospital in medicare.hospitals:
        here = street(hospital["addresses"][0].street)
        if here and not hospital["out"] and hospital["kind"] != "rural emergency":
            enrolled[hospital["state"], here.number].append((here, hospital["zip"], town(hospital["city"]), hospital["id"], hospital["name"]))

    found = []
    for old in lists.old_hospitals:
        number, name, here = old["ID"], old["NAME"], old["at"]
        # It calls Interfaith in Brooklyn psychiatric and Kings Mountain closed: what a person checked counts more.
        if number not in by_hand.SITES:
            if old["STATUS"] != "OPEN" or old["TYPE"] not in ("GENERAL ACUTE CARE", "CRITICAL ACCESS", "CHILDREN", "WOMEN"):
                continue
            if not here or one_specialty(name) or "PSYCHIATRIC" in old["NAICS_DESC"]:
                continue
        about = dict(id=number, name=name, address=f"{old['ADDRESS']}; {old['zip']}; {old['CITY']}, {old['state']}")
        owners = [
            (owner, called)
            for there, code, place, owner, called in (enrolled[old["state"], here.number] if here else ())
            if same_street(there, here) and (code == old["zip"] or place == old["town"])
        ]
        owner, called = owners[0] if owners else (None, "")
        site = dict(kind="site", name=name, numbers={owner for owner, _ in owners}, beds=max(old["BEDS"] or 0, 0), state=old["state"], zip=old["zip"], lon=old["lon"], lat=old["lat"])
        site |= dict(point=Point("archive", *at(old)), addresses=[Address(old["ADDRESS"], old["zip"], old["CITY"], "site")])
        if number in by_hand.NOT_A_HOSPITAL_NOW:
            left.put("second site, no hospital any more", **about)
        elif any(same_hospital(site, other, away) for away, other in listed.within(at(old), BESIDE)):
            pass
        elif number in by_hand.SITES:
            own = by_hand.SITES[number]
            shown = signs.at(at(old), [own, name])
            open_there = any(
                place["sure"] >= 0.9 and place["status"] == "open" and same_street(place["at"], here) == 2 for _, place in signs.urgent.within(at(old), 500)
            )
            if shown["grounds"] and shown["emergency"] or shown["on_map"] >= 0.6 or shown["listed"] >= 0.6 and shown["sure"] >= 0.8 or open_there:
                found.append({**site, "id": "c-" + number, "name": own, "names": [own]})
            else:
                left.put("second site, checked by hand, but no list shows it now", **about)
        else:
            if not owner:
                left.put("only in the archived list: closed, or not with Medicare", **about)
                continue
            shown = signs.at(at(old), [name, called])
            if shown["emergency"] and shown["on_map"] >= 0.5 and shown["listed"] >= 0.5 and shown["sure"] >= 0.9:
                found.append({**site, "id": f"{owner}-{number}", "name": name, "names": [name]})
            else:
                left.put("second site, too few signs that it is a hospital today", **about)
    for owner, name, state, city, code, source, lat, lon, *door in by_hand.NEW_SITES:
        site = dict(name=name, names=[name], kind="site", numbers={owner} - {""}, beds=50, state=state, zip=code, addresses=[Address("".join(door), code, city, "site")])
        if not any(same_hospital(site, other, away) for away, other in listed.within((lon, lat), BESIDE)):
            number = (owner + "-" if owner else "") + re.sub("[^a-z]+", "-", name.lower()).strip("-")
            found.append({**site, "id": number, "lon": lon, "lat": lat, "point": Point(source, lon, lat, origin="by hand")})
    return found


def one_each(sites):
    """
    [(a hospital, the entries that mean the same one)]. The biggest first: children's and second ones may be a part of it.
    Before all of them the rural emergency hospitals: another entry there is from the time when it had beds.
    """
    order = {"rural emergency": 0, "children": 2, "site": 2}
    sites = sorted(sites, key=lambda site: (order.get(site["kind"], 1), -site["beds"], site["id"]))
    near, taken, kept = Near(sites, at), set(), []
    for site in sites:
        if site["id"] not in taken:
            taken.add(site["id"])
            same = [other for away, other in near.within(at(site), 2000) if other["id"] not in taken and same_hospital(site, other, away)]
            taken.update(other["id"] for other in same)
            kept.append((site, same))
    return kept


def unknown(lists, medicare, finder, sites, left):
    """
    What a person should check: grounds with an emergency room where Medicare pays a hospital, and none of ours. Nearly all
    are emergency rooms without beds, and no list tells which. A hospital under another one's number may be among them.
    """
    checked = [old for old in lists.old_hospitals if old["ID"] in by_hand.NOT_A_HOSPITAL_NOW]
    ours, doors = Near(sites + checked, at), {}
    for here, row, owner in enrolled_addresses(lists, medicare):
        state, code = row["STATE"], row["ZIP CODE"][:5]
        entries = finder.old_by_number[state, here.number] + finder.by_number[state, here.number]
        places = [at(entry) for entry in entries if entry["zip"] == code and same_street(here, entry["at"])]
        for lon, lat in places + [point[1:3] for point in lists.exact_points(row["ADDRESS LINE 1"], code)]:
            doors[lon, lat] = dict(lon=lon, lat=lat, id=owner["CCN"], address=f"{row['ADDRESS LINE 1']}; {code}; {row['CITY']}, {state}")
    doors = Near(doors.values(), at)
    for grounds in lists.grounds:
        west, south, east, north = grounds["box"]
        middle = (west + east) / 2, (south + north) / 2
        reach = metres(middle, (east, north))
        if grounds["emergency"] and not ours.within(middle, reach + 150):
            if paid := doors.within(middle, reach + 60):
                door = paid[0][1]
                left.put("an emergency room of a hospital: does it have beds?", id=door["id"], name=grounds["name"], address=door["address"])


def label(hospital, ends):
    if hospital["id"] in by_hand.NAMES:
        return by_hand.NAMES[hospital["id"]]
    name = hospital["name"]
    # Medicare's list cuts names off after 50 letters.
    if hospital["kind"] != "site" and len(name) >= 50:
        name = ends.whole(max((other for other in hospital["names"] if alike(other, name) >= 0.8), key=len, default=name))
    # The archive's sign for the entry with the emergency room: "UPMC SHADYSIDE-ER".
    name = re.sub(r"-ER$", "", name)
    return care_name(re.sub(rf"\b({'|'.join(SHORT)})\b\.?", lambda match: SHORT[match[1]], name))


def addresses(medicare):
    """What `read` wants to have looked up."""
    return [(address.street, address.zip, None) for hospital in medicare.hospitals if hospital["kind"] for address in hospital["addresses"]]


def read(lists, medicare, left):
    """{kind: places} for the hospitals and the rural emergency hospitals. `left`: what isn't in, for each of the two."""
    kind_of = lambda site: "emergencyHospital" if site["kind"] == "rural emergency" else "hospital"  # noqa: E731
    signs = Signs(lists)
    finder, sites = Finder(lists, signs), []
    about = lambda site: dict(id=site["id"], name=site["name"], address="{0.street}; {0.zip}; {0.city}, ".format(site["addresses"][0]) + site["state"])  # noqa: E731
    for hospital in medicare.hospitals:
        why = hospital["out"]
        if not why:
            if point := finder.find(hospital):
                hospital["lon"], hospital["lat"], hospital["point"] = point.lon, point.lat, point
                sites.append(hospital)
                continue
            why = "no point for its address"
        left[kind_of(hospital)].put(why, **about(hospital))
    year = int(lists.work.sources["Medicare hospitals"]["edition"][:4])
    ends = Ends((hospital["name"] for hospital in medicare.hospitals), 50, {hospital["city"] for hospital in medicare.hospitals})
    found = {"hospital": [], "emergencyHospital": []}
    sites += second_sites(lists, medicare, signs, sites, left["hospital"])
    unknown(lists, medicare, finder, sites, left["hospital"])
    for site, same in one_each(sites):
        for other in same:
            left[kind_of(site)].put("the same hospital as another entry", **about(other), entry=site["id"])
        found[kind_of(site)].append(
            dict(
                id="cms-" + site["id"], name=label(site, ends), lat=site["lat"], lon=site["lon"], state=site["state"], year=year, point=whose(site["point"]),
                source="medicare-site" if site["kind"] == "site" else "medicare",
            )
        )  # fmt: skip
    return found
