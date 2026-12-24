"""
Tests of what scripts/build-places.py reads and cleans, with small made-up rows. Nothing is downloaded.
scripts/build-places.test.ts runs them with all the others; alone: python3 -I scripts/places/test_places.py
"""
import contextlib
import io
import sys
import tempfile
import types
import unittest
import zipfile
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.dont_write_bytecode = True

from places import by_hand, care, changes, files, hospitals, net, overture, parks, schools, where  # noqa: E402
from places import names  # noqa: E402
from places.addresses import address_key, same_street, street  # noqa: E402
from places.net import Left  # noqa: E402

try:
    import numpy as np

    HAVE_NUMPY = True
except ImportError:
    HAVE_NUMPY = False


class Stops(unittest.TestCase):
    """For tests of what must not go on."""

    @contextlib.contextmanager
    def stops(self, saying):
        with self.assertRaises(SystemExit) as stop, contextlib.redirect_stdout(io.StringIO()):
            yield
        self.assertRegex(str(stop.exception), saying)


def school(name, metres_north, street, rank=0, pupils=300, source="nces-public", year=2025):
    row = dict(id=f"{name}, {year}", name=name, year=year, lat=39 + metres_north / 111_195, lon=-94, rank=rank, pupils=pupils, source=source)
    return {**row, "address": address_key(street), "plain": names.plain(name)}


class Schools(Stops):
    ROW = '53003|5300348|{}|53|3900 Holly Park Dr South|Seattle|WA|98118|53|53033|King County|11|47.536423|-122.282546|42660|Seattle, WA|1|500|Seattle-Tacoma, WA|5309|53037|53037|2025-2026'

    def test_a_name_may_have_the_sign_between_the_columns(self):
        rows = schools.school_points([self.ROW.format('"Impact | Salish Sea Elementary"'), self.ROW.format("Plain Elementary")])
        self.assertEqual([(row[2], row[12], row[13]) for row in rows], [("Impact | Salish Sea Elementary", "47.536423", "-122.282546"), ("Plain Elementary", "47.536423", "-122.282546")])

    def test_columns_that_moved_stop_it(self):
        with self.stops("1 rows aren't built as they were"):
            schools.school_points([self.ROW.format("Plain Elementary"), self.ROW.format("Impact | Salish Sea Elementary")])

    def test_schools_side_by_side_stay_when_one_between_them_is_like_both(self):
        # Fort Osage, Missouri: a high and two middle schools, up to 640 m apart, and a career center between them.
        there = "25102 E US 24 HWY"
        campus = [school("FORT OSAGE HIGH", 0, there, pupils=1509), school("FIRE PRAIRIE MIDDLE", 640, there, pupils=726), school("OSAGE TRAIL MIDDLE", 271, there), school("CAR. TECH. CTR.", 230, there, rank=1)]
        self.assertEqual({one["name"] for one in schools.one_each(campus)}, {"FORT OSAGE HIGH", "FIRE PRAIRIE MIDDLE", "OSAGE TRAIL MIDDLE"})

    def test_one_roof_is_one_place(self):
        there = "1 Main St"
        house = [school("Big Elementary", 0, there), school("Little Prekindergarten", 200, there, rank=0.5), school("Annex Middle", 90, there, pupils=20), school("Upstairs High", 20, "2 Side St", pupils=30)]
        self.assertEqual([one["name"] for one in schools.one_each(house)], ["Big Elementary"])

    def test_a_private_school_with_a_new_number_is_one(self):
        def kept(*rows):
            return [one["name"] for one in schools.one_each([school(*row[:3], rank=0.2, pupils=row[4], source="nces-private", year=row[3]) for row in rows])]

        there = "4650 Bissonnet St"
        self.assertEqual(kept(("EPISCOPAL HIGH SCHOOL BELLAIRE", 0, there, 2023, 821), ("EPISCOPAL HIGH SCHOOL", 117, there, 2021, 797)), ["EPISCOPAL HIGH SCHOOL BELLAIRE"])
        for one, other in [
            # Two schools of one parish, and one of them didn't answer this time.
            (("SAN GABRIEL MISSION ELEMENTARY SCHOOL", 0, "416 S Mission Dr", 2023, 193), ("SAN GABRIEL MISSION HIGH SCHOOL", 204, "254 S Santa Anita St", 2021, 134)),
            # Perhaps one that moved, perhaps two: nobody can tell.
            (("MIDDLE RUN PAROCHIAL SCHOOL", 0, "1892 Mainsville Rd", 2021, 40), ("MIDDLE RUN SCHOOL", 268, "901 Means Hollow Rd", 2019, 36)),
            # Both answered the same survey.
            (("OAK HILL LOWER SCHOOL", 0, there, 2023, 300), ("OAK HILL UPPER SCHOOL", 200, there, 2023, 200)),
        ]:
            self.assertEqual(kept(one, other), [one[0], other[0]])

    def test_names_that_mean_no_school(self):
        for name, why in {
            "Haines Home School": "teaching at home",
            "Acceleration Day and Evening Academy": None,
            "Edison Evening Academy": "adults",
            "Tacoma Online High School": "online only",
            "Highland Park High School": None,
        }.items():
            self.assertEqual(schools.why_not(name), why, name)
        self.assertIn("010096000367", schools.CALLED_HOME)

    def test_school_names(self):
        writer = names.Names()
        for listed, said in {
            "Legacy Traditional School ? Gilbert": "Legacy Traditional School - Gilbert",
            "Arkansas State University?Midsouth Technical Center": "Arkansas State University - Midsouth Technical Center",
            "Cornerstone Ministries Dba Grace Academy": "Grace Academy",
            "Paideia Classical Christian School (Dba)": "Paideia Classical Christian School",
            "ABC Learning Centre, Inc (Dba ABC-Stewart School)": "ABC-Stewart School",
            "Tri State Christian Academydba Boonsboro Academy": "Boonsboro Academy",
            "SSDS of GMC D/B/A the Hebrew Academy": "The Hebrew Academy",
            "Diamondback Elementary School": "Diamondback Elementary School",
            "GRAUER SCHOOL THE": "The Grauer School",
            "Achievement Center of Sarasota the": "The Achievement Center of Sarasota",
        }.items():
            self.assertEqual(schools.school_name(writer, listed), said)


class CareNames(unittest.TestCase):
    def test_care_names(self):
        for listed, said in {
            "PAVILION AT JACKSONVILLE, THE": "The Pavilion at Jacksonville",
            "BRADFORD HOME, LLC, THE": "The Bradford Home",
            "THE LANDINGS OF KAUKAUNA (THE)": "The Landings of Kaukauna",
            "DAMAS HOSPITAL SNF": "Damas Hospital SNF",
            "LINCOLN AFH": "Lincoln AFH",
            "CHESTNUT CBRF, LLC": "Chestnut CBRF",
            "ADL BEST CARE LLC3": "ADL Best Care LLC3",
            "MOUNTAIN VIEW COTTAGES VIII": "Mountain View Cottages VIII",
            "VILLA MARGO VI": "Villa Margo VI",
            "MT CARMEL HEALTH CTR": "Mt Carmel Health Ctr",
            "ROSEMARY HEALTH, LLC, DBA ROSEMARY HOUSE": "Rosemary House",
            "CORPUS CHRISTI MEDICAL CENTER,THE": "The Corpus Christi Medical Center",
            "O U MEDICAL CENTER": "OU Medical Center",
            "UNIVERSITY HOSPITAL S U N Y HEALTH SCIENCE CENTER": "University Hospital SUNY Health Science Center",
            "T J SAMSON COMMUNITY HOSPITAL": "T J Samson Community Hospital",
            "OU MEDICAL CENTER EDMOND-ER": "OU Medical Center Edmond-ER",
            "TEXAS CHILDRENS HOSPITAL": "Texas Children's Hospital",
            "UOFL HEALTH - SHELBYVILLE HOSPITAL": "UofL Health - Shelbyville Hospital",
            "ADVENTHEALTH OCALA": "AdventHealth Ocala",
            "EAST LOS ANGELES DOCTORS HOSPITAL": "East Los Angeles Doctors Hospital",
            "ALPINE VIEW LODGE - DBA CIOFFI ENT.": "Alpine View Lodge",
            "ADIRONDACK MANOR HFA D.B.A. WILLOW PARK": "Willow Park",
            "GOOD SAMARITAN SOCIETY - LAS CRUCES": "Good Samaritan Society - Las Cruces",
            "MC CAMEY HOSPITAL": "McCamey Hospital",
            "CHALET AT OLD CUTLER (THE), LLC": "The Chalet at Old Cutler",
            "TORRANCE MEMORIAL MED CTR SNF/DP": "Torrance Memorial Med Ctr SNF/DP",
            "WINSTON-SALEM MANOR": "Winston-Salem Manor",
            "BROOKDALE CHAMBREL ROSWELL MC": "Brookdale Chambrel Roswell MC",
            "ASCENSION MACOMB OAKLAND HOSP - MADISON HGHTS CAMPUS": "Ascension Macomb Oakland Hosp - Madison Heights Campus",
            "FT Washington Rehabilitation and Wellness Center": "Fort Washington Rehabilitation and Wellness Center",
        }.items():
            self.assertEqual(names.care_name(listed), said)

    def test_what_nobody_sees_goes(self):
        for listed, said in {
            "MEADOWVIEW MEMORY CARE VILLAGE \xadMARION": "Meadowview Memory Care Village Marion",
            'WE """"R"""" FAMILY USA CORP': 'We "R" Family USA',
            "Sun\u200brise\u202e Manor\x07": "Sunrise Manor",
            "Two\r\nLines\tof Care": "Two Lines of Care",
        }.items():
            self.assertEqual(names.care_name(listed), said)
            self.assertEqual(names.tidy(names.tidy(listed)), names.tidy(listed))
        self.assertEqual(names.tidy("Sun\u200brise\x00 Manor"), "Sunrise Manor")

    def test_names_that_the_list_cut_off(self):
        whole = ["A NURSING AND REHABILITATION CENTER"] * 20 + ["B REHABILITATION"] * 8 + ["C HEALTHCARE"] * 3 + ["D CARE"] * 9 + ["E NURSING HOME"] * 5
        ends = names.Ends(whole, 50, ["Southport", "Winter Park", "Windham"])
        for listed, said in {
            "BROOKWOOD GARDENS REHABILITATION AND NURSING CENTE": "BROOKWOOD GARDENS REHABILITATION AND NURSING CENTER",
            "Mission Point Nursing & Physical Rehabilitation Ce": "Mission Point Nursing & Physical Rehabilitation Center",
            "HOLLY SPRINGS REHABILITATION AND HEALTHCARE CENTER": "HOLLY SPRINGS REHABILITATION AND HEALTHCARE CENTER",
            "GREENBRIAR HEALTHCARE REHABILITATION AND NURSING C": "GREENBRIAR HEALTHCARE REHABILITATION AND NURSING …",
            "Liberty Commons Nursing & Rehab Center of Southpor": "Liberty Commons Nursing & Rehab Center of Southport",
            "Arboretum Nursing and Rehabilitation Center of Win": "Arboretum Nursing and Rehabilitation Center …",
            "PILLARS OF NORTH COUNTY HEALTH & REHAB CENTER, THE": "PILLARS OF NORTH COUNTY HEALTH & REHAB CENTER, THE",
            "Short Nursing Cente": "Short Nursing Cente",
        }.items():
            self.assertEqual(ends.whole(listed), said)


def home(name, metres_north=0, address="1 Main St", source="hifld-archive", **more):
    row = dict(id=f"{name}, {address}", name=name, lat=43 + metres_north / 111_195, lon=-89, at=street(address), zip="53703", state="WI", beds=0, source=source, year=2021, point="")
    return {**row, **more}


def archived(name, type="ASSISTED LIVING", state="WI", beds=20):
    return dict(NAME=name, TYPE=type, state=state, BEDS=beds)


class CareHomes(unittest.TestCase):
    def test_which_rows_are_homes(self):
        for row, stays in [
            (archived("SUNRISE MANOR"), True),
            (archived("SUNRISE MANOR", "NURSING HOME"), False),
            # Maine's and Vermont's residential homes are all called nursing homes.
            (archived("BIRCHWOODS RESIDENTIAL CARE", "NURSING HOME", "ME", 34), True),
            (archived("BIRCHWOODS NURSING AND REHABILITATION", "NURSING HOME", "ME", 34), False),
            (archived("280 MAIN ST APT B", "NURSING HOME", "ME", 2), False),
            (archived("ELM STREET", "NURSING HOME", "VT", -999), False),
            # Offices, clinics, and a hospice with beds.
            (archived("DIGNITY HOSPICE OF UTAH", "NOT AVAILABLE", "UT", 0), False),
            (archived("CENTER FOR HOPE HOSPICE", state="NJ", beds=0), False),
            (archived("THE OLIVIA WHITE HOSPICE HOME", state="AZ", beds=10), True),
            (archived("CIRCLEVILLE CLINIC", state="UT", beds=0), False),
            (archived("SANTA FE SURGERY CENTER", state="NM"), False),
            (archived("SUNNY ADULT DAY CARE", state="AR"), False),
            (archived("SUNNY ADULT DAY CARE AND ASSISTED LIVING"), True),
            (archived("ARMS HOME HEALTH CARE", state="MN"), True),
            (archived("TIMPANOGOS IMAGING", "NOT AVAILABLE", "UT", 5), False),
            (archived("ST. MARY'S UNIT 4", "NOT AVAILABLE", "IA", 5), False),
            (archived("WELCOME HOME ASSISTED LIVING", "NOT AVAILABLE", "MO", 5), True),
            (archived("CASA BELLA", "NOT AVAILABLE", "FL", 5), True),
        ]:
            self.assertEqual(care.not_a_home(row) is None, stays, row)

    def test_a_nursing_home_without_an_address_to_look_up(self):
        """South Mountain Restoration Center, Pennsylvania: 159 beds, and Medicare's address for it is "BUILDING #1"."""
        row = {
            "Provider Name": "SOUTH MOUNTAIN RESTORATION CEN", "Provider Address": "BUILDING #1", "City/Town": "SOUTH MOUNTAIN", "State": "PA",
            "ZIP Code": "17261", "Telephone Number": "7177493121",
        }  # fmt: skip

        def old(**more):
            one = {
                "NAME": "SOUTH MOUNTAIN RESTORATION CENTER", "ADDRESS": "10058 SOUTH MOUNTAIN ROAD", "TELEPHONE": "(717) 749-3121", "STATUS": "OPEN",
                "VAL_METHOD": "IMAGERY/OTHER", "state": "PA", "zip": "17261", "town": "SOUTHMOUNTAIN", "lon": -77.49, "lat": 39.84, **more,
            }  # fmt: skip
            return {**one, "at": street(one["ADDRESS"])}

        def found(row, *homes):
            home = care.by_phone(row, care.with_phone(homes), {"17261": ((-77.49, 39.85), 3000)})
            return home and (home["lon"], home["lat"])

        there = (-77.49, 39.84)
        self.assertEqual(found(row, old()), there)
        for why, homes in {
            "another phone": [old(TELEPHONE="717-749-0000")],
            "another state": [old(state="MD")],
            "another town": [old(zip="17268", town="WAYNESBORO")],
            "another home with this phone": [old(NAME="WAYNE HEIGHTS MANOR")],
            "a point nobody has looked at": [old(VAL_METHOD="GEOCODE")],
            "far outside the ZIP code": [old(lat=39.95)],
            "two places": [old(), old(ADDRESS="1 OTHER ROAD", lat=39.85)],
            "the middle of a town": [old(), old(ADDRESS="1 A ST", TELEPHONE=""), old(ADDRESS="2 B ST", TELEPHONE="")],
        }.items():
            self.assertIsNone(found(row, *homes), why)
        # A new name at the address as it was written before, and a typing mistake.
        self.assertEqual(found({**row, "Provider Address": "FIRST & EMMERT STREET"}, old(NAME="TALIHINA MANOR", ADDRESS="First & Emmert Street")), there)
        self.assertEqual(found({**row, "Provider Address": "10058 S MOUNTAIN RD"}, old()), there)
        # It has moved since.
        self.assertIsNone(found({**row, "Provider Address": "400 NEW DRIVE"}, old()))

    def test_a_name_that_was_cut(self):
        self.assertEqual(care.uncut("SOUTH MOUNTAIN RESTORATION CEN", "SOUTH MOUNTAIN RESTORATION CENTER"), "SOUTH MOUNTAIN RESTORATION CENTER")
        # Oklahoma's rows have the county behind the name.
        self.assertEqual(care.uncut("EASTWOOD MANOR", "EASTWOOD MANOR OTTAWA"), "EASTWOOD MANOR")
        self.assertEqual(care.uncut("Kendal At Longwood", "KENDAL AT LONGWOOD"), "Kendal At Longwood")

    def test_house_numbers_in_queens(self):
        for code, listed, said in [
            ("11375", "71 44 Yellowstone Boulevard", "71-44 Yellowstone Boulevard"),
            ("11354", "119 - 19 Graham Court", "119-19 Graham Court"),
            ("11369", "100 17  23rd Avenue", "100-17  23rd Avenue"),
            ("11692", "350 Beach 54th Street", "350 Beach 54th Street"),
            ("11354", "36-17 Parsons Boulevard", "36-17 Parsons Boulevard"),
            # A range, in Brooklyn.
            ("11213", "810 20 St. Marks Avenue", "810 20 St. Marks Avenue"),
        ]:
            self.assertEqual(care.address_of({"State": "NY", "ZIP Code": code, "Provider Address": listed}), said)

    def test_a_home_is_there_once(self):
        def kept(*homes):
            return [one["name"] for one in care.one_each(homes, Left())]

        nursing = home("The Lutheran Village at Miller's Grant", 0, "9000 Fathers Legacy", "medicare")
        self.assertEqual(kept(nursing, home("Lutheran Village at Miller Grant", 68, "9000 Father's Legacy Ln")), [nursing["name"]])
        self.assertEqual(kept(home("Elm House, LLC", 0, "1 Elm St"), home("Elm Houses", 30, "7 Oak St")), ["Elm House, LLC"])
        # Houses with numbers of their own.
        self.assertEqual(kept(home("Bethel Menasha II", 0, "1 Elm St"), home("Bethel Menasha III", 30, "3 Elm St")), ["Bethel Menasha II", "Bethel Menasha III"])
        self.assertEqual(kept(home("Carefree 1", 0, "1 Elm St"), home("Carefree 2", 30, "3 Elm St")), ["Carefree 1", "Carefree 2"])

    def test_closed_for_good(self):
        def here(name, status, metres_north=0):
            return dict(name=name, status=status, lon=-89, lat=43 + metres_north / 111_195)

        for around, closed in [
            ([here("Thornton Gardens Assisted Living", "permanently_closed", 20)], True),
            ([here("Thornton Gardens", "open", 20)], False),
            ([here("Maple Court", "permanently_closed", 20)], False),
            ([here("Thornton Gardens", "permanently_closed", 250)], False),
            # Under a new name or owner somebody lives there still.
            ([here("Thornton Gardens", "permanently_closed", 20), here("Sunrise of Thornton", "open", 30)], False),
            ([here("Thornton Gardens", "permanently_closed", 20), here("Thornton Gardens Senior Living", None, 200)], False),
            ([here("Thornton Gardens", "permanently_closed", 20), here("Corner Clinic", "open", 200)], True),
        ]:
            self.assertEqual(overture.Closed(around).has("THORNTON GARDENS", (-89, 43)), closed, around)


def hospital(name, metres_north, street, number, kind="general", beds=100, code="77030"):
    return dict(id=number, numbers={number}, name=name, kind=kind, beds=beds, lon=-95.4, lat=29.7 + metres_north / 111_195, state="TX", zip=code, addresses=[hospitals.Address(street, code, "HOUSTON", "list")])


class Hospitals(unittest.TestCase):
    def kept(self, *sites):
        return {site["name"]: [other["name"] for other in same] for site, same in hospitals.one_each(sites)}

    def test_two_side_by_side_are_two(self):
        # Fannin and Bertner Street in Houston, 120 to 290 m from door to door.
        center = [
            hospital("HOUSTON METHODIST HOSPITAL", 0, "6565 FANNIN", "450358", beds=946),
            hospital("TEXAS CHILDRENS HOSPITAL", 150, "6621 FANNIN STREET", "453304", "children", 973),
            hospital("BAYLOR ST LUKES MEDICAL CENTER", 290, "6720 BERTNER AVENUE", "450193", beds=850),
            # Wall to wall, with neighboring numbers.
            hospital("MOUNTAIN VIEW HOSPITAL", 5000, "2325 CORONADO STREET", "130065", beds=43),
            hospital("IDAHO FALLS COMMUNITY HOSPITAL", 5030, "2327 CORONADO STREET", "130074", beds=88),
        ]
        self.assertEqual(self.kept(*center), {site["name"]: [] for site in center})

    def test_one_hospital_is_there_once(self):
        big = hospital("PROVIDENCE MISSION HOSPITAL", 0, "27700 MEDICAL CENTER ROAD", "050567", beds=500)
        for same in [
            # The same address, with a number of its own, on another floor, or in a ZIP code of its own.
            hospital("CHILDRENS HOSPITAL AT MISSION", 40, "27700 MEDICAL CENTER RD, 5TH FLOOR", "053306", "children"),
            hospital("CHILDRENS HOSPITAL AT MISSION", 40, "27700 MEDICAL CENTER RD", "053306", "children", code="77031"),
            # As far as the lists' points of one address may lie apart.
            hospital("MISSION HOSPITAL", 1500, "27700 MEDICAL CENTER ROAD", "050999"),
            # The same number.
            {**hospital("WOMENS CENTER", 200, "1 SIDE STREET", "x", "site"), "numbers": {"051111", "050567"}},
            # The same name, or which building of it.
            hospital("PROVIDENCE MISSION HOSPITAL", 200, "1 SIDE STREET", "y", "site"),
            hospital("PROVIDENCE MISSION HOSPITAL - NORTH TOWER", 200, "1 SIDE STREET", "y", "site"),
        ]:
            self.assertEqual(self.kept(same, big), {big["name"]: [same["name"]]}, same)

    def test_farther_apart_only_the_address_says_so(self):
        big = hospital("MEMORIAL HOSPITAL", 0, "1 MAIN STREET", "450001", beds=500)
        for other in [
            {**hospital("MEMORIAL HOSPITAL NORTH", 400, "9 HILL ROAD", "x", "site"), "numbers": {"450001"}},
            hospital("WOMENS HOSPITAL", 400, "1 MAIN STREET", "450002", code="77031"),
            hospital("WOMENS HOSPITAL", 2100, "1 MAIN STREET", "450002"),
            hospital("MEMORIAL CHILDRENS HOSPITAL", 200, "9 HILL ROAD", "453300", "children"),
            hospital("UNIVERSITY HOSPITAL", 200, "9 HILL ROAD", "450002"),
        ]:
            self.assertEqual(self.kept(big, other), {big["name"]: [], other["name"]: []}, other)

    def test_an_entry_from_when_it_had_beds_goes(self):
        now = hospital("BULLOCK COUNTY HOSPITAL", 0, "102 WEST CONECUH AVENUE", "010110", "rural emergency", 0)
        before = hospital("BULLOCK COUNTY HOSPITAL", 10, "102 W CONECUH AVE", "010110-1", "site", 61)
        self.assertEqual([(site["id"], len(same)) for site, same in hospitals.one_each([before, now])], [("010110", 1)])

    def test_a_state_road_has_many_names(self):
        for one, other, same in [
            ("329 NC-801 N", "329 NC HIGHWAY 801 N", 2),
            ("329 NC HWY 801 N", "329 HIGHWAY 801 NORTH", 2),
            ("329 NC-801 N", "329 NC HIGHWAY 801 S", 0),
            ("329 NC-801 N", "329 NC HIGHWAY 81 N", 0),
            # Northeast 5th Street is no road of Nebraska.
            ("100 NE 5TH ST", "100 HIGHWAY 5", 0),
        ]:
            self.assertEqual(same_street(street(one), street(other)), same, (one, other))

    def second(self):
        """Nobody has checked the one on a state road, one is in by hand, one has closed, and one is in no list."""

        def old(number, name, address, east, kind="GENERAL ACUTE CARE", status="OPEN"):
            return dict(ID=number, NAME=name, ADDRESS=address, TYPE=kind, STATUS=status, NAICS_DESC=kind, BEDS=50, CITY="TOWN", town="TOWN", state="NC", zip="27006", at=street(address), lon=-80 + east, lat=36)

        def row(address, number="340047"):
            return {"ADDRESS LINE 1": address, "ZIP CODE": "270060000", "CITY": "TOWN", "STATE": "NC", "ENROLLMENT ID": "O" + number, "CCN": number, "DOING BUSINESS AS NAME": "", "ORGANIZATION NAME": "BIG HOSPITAL"}

        def grounds(name, east):
            return dict(name=name, emergency=True, box=(-80.001 + east, 35.999, -79.999 + east, 36.001))

        def place(name, address, east):
            return dict(name=name, kind="hospital", status="open", sure=0.99, state="NC", town="TOWN", zip="27006", at=street(address), lon=-80 + east, lat=36, phone="")

        big = {**hospital("BIG HOSPITAL", 0, "1 MAIN STREET", "340047"), "lon": -80, "lat": 36, "state": "NC", "zip": "27006", "city": "TOWN", "out": None}
        rural = {**hospital("SMALL HOSPITAL", 0, "9 LAKE ROAD", "340900", "rural emergency"), "state": "NC", "city": "TOWN", "out": None}
        medicare = types.SimpleNamespace(hospitals=[big, rural], enrolled={}, by_enrollment={"O340047": row("1 MAIN STREET"), "O340900": row("9 LAKE ROAD", "340900")})
        lists = types.SimpleNamespace(
            old_hospitals=[
                old("1", "DAVIE MEDICAL CENTER", "329 NC HIGHWAY 801 N", 0.1),
                old("2", "INTERFAITH MEDICAL CENTER", "5 ATLANTIC AVENUE", 0.2, "PSYCHIATRIC", "CLOSED"),
                old("3", "EAST CAMPUS", "7 HILL ROAD", 0.3),
            ],
            enrolled_too=[row("329 NC-801 N"), row("5 ATLANTIC AVE"), row("7 HILL RD"), row("8 POND RD"), row("9 LAKE ROAD", "340900")],
            grounds=[grounds("Davie Medical Center", 0.1), grounds("Interfaith Medical Center", 0.2), grounds("East Campus", 0.3), grounds("West Emergency Room", 0.5), grounds("Small Hospital", 0.6)],
            places=[place("Davie Medical Center", "329 NC-801 N", 0.1), place("Interfaith Medical Center", "5 Atlantic Ave", 0.2), place("West Emergency Room", "8 Pond Rd", 0.5), place("Small Hospital", "9 Lake Road", 0.6)],
            exact_points=lambda *_: [],
        )
        checked = dict(SITES={"2": "Interfaith"}, NOT_A_HOSPITAL_NOW={"3": "closed"}, NEW_SITES=[("340047", "New Campus", "NC", "Town", "27006", "picture", 36, -79.6, "2 ELM ST"), ("340047", "Another Door", "NC", "Town", "27006", "picture", 36.0001, -80, "1 MAIN ST")])
        signs, left = hospitals.Signs(lists), Left()
        with mock.patch.multiple(by_hand, **checked):
            sites = [big, *hospitals.second_sites(lists, medicare, signs, [big], left)]
            hospitals.unknown(lists, medicare, hospitals.Finder(lists, signs), sites, left)
        return sites[1:], left

    def test_a_second_site_is_in_when_the_lists_or_a_person_say_so(self):
        found, left = self.second()
        self.assertEqual([(site["id"], site["name"]) for site in found], [("340047-1", "DAVIE MEDICAL CENTER"), ("c-2", "Interfaith"), ("340047-new-campus", "New Campus")])
        self.assertIn(("second site, no hospital any more", "3"), [(row["why"], row["id"]) for row in left.rows])

    def test_an_emergency_room_nobody_has_checked_is_written_down(self):
        rows = [row for row in self.second()[1].rows if "does it have beds?" in row["why"]]
        self.assertEqual([(row["name"], row["id"], row["address"]) for row in rows], [("West Emergency Room", "340047", "8 POND RD; 27006; TOWN, NC")])

    def test_short_words_are_written_out(self):
        for name, better in [("UPMC SHADYSIDE-ER", "UPMC Shadyside"), ("OVERLAND PARK REG MED CTR", "Overland Park Regional Medical Center"), ("ST. MARY MEM. HOSP", "St. Mary Memorial Hospital"), ("MEDINA HOSPITAL", "Medina Hospital")]:
            self.assertEqual(hospitals.label(hospital(name, 0, "", "x", "site"), None), better)

    def test_the_kind_is_in_the_text_and_not_in_the_number(self):
        def listed(number, kind):
            return {"Facility ID": number, "Facility Name": "COUNTY HOSPITAL " + number, "Hospital Type": kind, "City/Town": "TOWN", "State": "TX", "ZIP Code": "79000", "Telephone Number": "", "Address": f"{number} MAIN ST", "Hospital Ownership": "", "Emergency Services": "Yes"}

        def enrolled(number, kind):
            return {"CCN": number, "ENROLLMENT ID": "O" + number, "PROVIDER TYPE TEXT": "PART A PROVIDER - " + kind, "ADDRESS LINE 1": f"{number} MAIN ST", "ZIP CODE": "79000", "CITY": "TOWN", "STATE": "TX", "PRACTICE LOCATION TYPE": "MAIN", "DOING BUSINESS AS NAME": "COUNTY HOSPITAL " + number, "ORGANIZATION NAME": "COUNTY", "SUBGROUP - SPECIALTY HOSPITAL": ""}

        def service(number, ended="00", now=""):
            return {"PRVDR_NUM": number, "PGM_TRMNTN_CD": ended, "CROSS_REF_PROVIDER_NUMBER": now, "BED_CNT": "25", "OB_SRVC_CD": "0", "DCTD_ER_SRVC_CD": "1", "PHNE_NUM": ""}

        rural, critical, acute = "RURAL EMERGENCY HOSPITAL (REH)", "CRITICAL ACCESS HOSPITAL", "HOSPITAL"
        lists = types.SimpleNamespace(
            # The second has a number like a rural emergency hospital's, the third and the fourth work under a new one.
            hospitals=[listed("450900", "Rural Emergency Hospital"), listed("450779", "Acute Care Hospitals"), listed("450100", "Acute Care Hospitals"), listed("450200", "Acute Care Hospitals")],
            enrolled=[enrolled("450900", rural), enrolled("450779", acute), enrolled("670901", rural), enrolled("670779", critical), enrolled("670902", rural), enrolled("452000", acute)],
            enrolled_too=[],
            services=[service("450900"), service("450779"), service("450100", "07", "670901"), service("670901"), service("450200", "07", "670779"), service("670779"), service("452000")],
        )
        medicare = hospitals.Medicare(lists)
        self.assertEqual(
            {one["id"]: (one["kind"], one["out"]) for one in medicare.hospitals},
            # The last one is only in the enrollment file. A long-term hospital (45 20..) is called just a hospital there.
            {"450900": ("rural emergency", None), "450779": ("general", None), "450100": ("rural emergency", None), "450200": ("critical access", None), "670902": ("rural emergency", None)},
        )
        self.assertEqual(medicare.hospitals[2]["numbers"], {"450100", "670901"})


class Downloads(Stops):
    CSV = b"id,name,state\r\n1,A,TX\r\n2,B,TX\r\n"

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    def zipped(self):
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("list.csv", self.CSV * 500)
        return out.getvalue()

    def work(self, last=()):
        return net.Work(self.folder, dict(last), [])

    def test_a_broken_one_is_not_kept(self):
        page = b"<!DOCTYPE html><html><body><p>Down for repairs, back at 5, sorry</p></body></html>\n"
        for url, answers in {
            "https://example.org/list.csv?x=1": [page, b"", self.CSV[:-7], self.CSV[:-2] + b",", self.CSV],
            "https://example.org/list.zip": [page, b"", self.zipped()[:-60], self.zipped()[:200], self.zipped()],
            "https://example.org/list.parquet": [page, b"", b"PAR1 half of it", b"PAR1 all of it PAR1"],
        }.items():
            *bad, good = answers
            for answer in bad:
                with mock.patch.object(net, "fetch", return_value=answer), self.stops("is broken: .*wasn't kept"):
                    self.work().save(url)
                self.assertEqual([*self.folder.iterdir()], [], url)
            with mock.patch.object(net, "fetch", return_value=good), contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(self.work().save(url).read_bytes(), good)
            with mock.patch.object(net, "fetch", side_effect=AssertionError):
                self.work().save(url).unlink()

    def test_a_list_that_is_too_short_is_downloaded_again(self):
        url, last = "https://example.org/list.csv", {"Homes": {"rows": 1000, "edition": "2025"}}
        with mock.patch.object(net, "fetch", return_value=self.CSV), contextlib.redirect_stdout(io.StringIO()):
            work = self.work(last)
            file, other = work.save(url), work.save("https://example.org/other.csv")
            with self.stops("(?s)1,000 last time.*deleted.*--fewer"):
                work.rows("Homes", 2, "2026", url)
        self.assertEqual((file.exists(), other.exists()), (False, True))
        work.rows("Homes", 950, "2026", url)
        work.fewer = ["Homes"]
        work.rows("Homes", 2, "2026", url)
        self.assertEqual(work.sources["Homes"]["rows"], 2)


class Changes(Stops):
    def report(self, before, after, allowed=()):
        with tempfile.TemporaryDirectory() as folder, contextlib.redirect_stdout(io.StringIO()):
            changes.report(before, after, Path(folder) / "changes.tsv", allowed)

    def test_too_much_stops_it(self):
        before = [("airport", 350_000 + 100 * i, -970_000, f"Field {i}") for i in range(100)]
        few = [(kind, north, east, "Other" if i < 10 else name) for i, (kind, north, east, name) in enumerate(before)]
        self.report(before, few)
        self.report([], before)
        self.report(before, before + [("airport", 0, i, "New") for i in range(500)])
        for wrong in (
            [(kind, north, -east, name) for kind, north, east, name in before],
            [(kind, north, east + 100, name) for kind, north, east, name in before],
            [(kind, north, east, "") for kind, north, east, _ in before],
            before[:80],
        ):
            with self.stops("(?s)of 100 places of the kind airport would be gone, moved or renamed. Nothing was written.*--changed airport"):
                self.report(before, wrong)
            self.report(before, wrong, ["airport"])


class Files(Stops):
    def test_half_a_file_counts_as_none(self):
        body = b"SP" + bytes([files.VERSION]) + (35).to_bytes(1, "little") + (-98).to_bytes(2, "little", signed=True) + files.NOBODY
        raw = body + files.pack_places({kind: [(3000, 4000, "A school")] if kind == "school" else [] for kind in files.KINDS})
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / "35_-98.bin"
            files.replace(file, files.zipped(raw))
            self.assertEqual((files.contents(file), files.read_places(file)), (raw, [("school", 353_000, -976_000, "A school")]))
            whole = file.read_bytes()
            for damaged in (whole[: len(whole) // 2], b"", b"no gzip", whole[:-3], whole[:-6] + b"123456"):
                file.write_bytes(damaged)
                self.assertEqual((files.contents(file), files.read_places(file)), (None, []))
            self.assertIsNone(files.contents(Path(folder) / "none.bin"))
            # A disk that fills up leaves the old file as it was.
            files.replace(file, whole)
            with mock.patch.object(Path, "replace", side_effect=OSError), self.assertRaises(OSError):
                files.replace(file, b"half")
            self.assertEqual(file.read_bytes(), whole)

    def test_a_file_of_the_version_before_still_tells_what_changed(self):
        kinds = {kind: [(3000, 4000, "A " + kind)] for kind in files.KINDS}
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / "35_-98.bin"
            for version, known in files.KINDS_OF.items():
                with mock.patch.object(files, "KINDS", known):
                    raw = b"SP" + bytes([version]) + (35).to_bytes(1, "little") + (-98).to_bytes(2, "little", signed=True) + files.NOBODY + files.pack_places(kinds)
                files.replace(file, files.zipped(raw))
                self.assertEqual([(kind, name) for kind, _, _, name in files.read_places(file)], [(kind, "A " + kind) for kind in known])
            files.replace(file, files.zipped(raw[:2] + bytes([files.VERSION + 1]) + raw[3:]))
            self.assertEqual(files.read_places(file), [])
        # New kinds only at the end: the app reads them in this order.
        self.assertEqual(files.KINDS[:5], files.KINDS_OF[1])

    def test_a_name_with_hidden_signs_is_no_name(self):
        place = dict(kind="care", lat=35, lon=-98)
        for name in ("Two\nLines", "Sun\u200brise", "x" * 201):
            with self.stops("Not a place"):
                files.places_by_square([{**place, "name": name}])
        files.places_by_square([{**place, "name": "Sunrise Manor …"}, {**place, "name": None}])


@unittest.skipUnless(HAVE_NUMPY, "needs numpy")
class Where(Stops):
    def homes(self):
        return where.Homes({"WA": ([-122.3], [47.5]), "AK": ([-150.0], [61.2])})

    def test_places_stand_in_their_state(self):
        homes = self.homes()
        for state, lon, lat, there in [
            ("WA", -122.28, 47.53, True), ("WA", -122.6, 47.4, True), ("WA", 47.5, 11.0, False), ("WA", 122.3, 47.5, False),
            ("WA", -122.3, 45.5, False), ("AK", -122.3, 47.5, False), ("AK", -151.5, 60.5, True), ("GU", 144.8, 13.5, True), ("GU", -144.8, 13.5, False), ("ZZ", -122.3, 47.5, False),
        ]:  # fmt: skip
            self.assertEqual(homes.has(state, lon, lat), there, (state, lon, lat))

    def test_a_few_strays_go_and_many_stop_it(self):
        good = dict(id="1", name="A", lon=-122.3, lat=47.5, state="WA")
        left = Left()
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(where.at_home("school", [good] * 50 + [{**good, "lon": 47.5, "lat": 11}] * 3, self.homes(), left), [good] * 50)
        self.assertEqual((left["not in the state its row names"], len(left.rows)), (3, 3))
        # The longitudes without their minus sign.
        with self.stops("airport: 50 of 50 places aren't in the state"):
            where.at_home("airport", [{**good, "lon": 122.3}] * 50, self.homes(), Left())

    def test_where_a_list_is_missing(self):
        from places import gaps

        states = {
            "MI": (np.array([-85.5, -85.875, -85.825]), np.array([42.5, 41.075, 41.075]), np.array([10, 9, 1])),
            "IN": (np.array([-85.875, -85.825]), np.array([41.076, 41.076]), np.array([1, 9])),
        }
        # In the second square from the south-west corner: one box east of the first two in the second row.
        self.assertEqual(gaps.table(states), {(41, -86): {"MI": f"{1 << 399 - 22:0100x}"}, (42, -86): {"MI": ""}})


class ByHand(unittest.TestCase):
    def test_park_names(self):
        self.assertEqual([parks.park_name(name) for name in ("Lakes at Countrywood, The", "HOLDING LLC DBA SUNNY MHP", "N/A")], ["THE LAKES AT COUNTRYWOOD", "SUNNY MOBILE HOME PARK", None])

    def test_parks_that_are_gone(self):
        self.assertEqual(len(by_hand.GONE_PARKS), 31)
        for stays in ("9375", "9355", "9350", "9366", "9378"):
            self.assertNotIn(stays, by_hand.GONE_PARKS)

    def test_every_hospital_by_hand_is_there_once(self):
        gone, sites = set(by_hand.NOT_A_HOSPITAL_NOW), set(by_hand.SITES)
        self.assertEqual(gone & sites, set())
        self.assertEqual(len({(name, city) for _, name, _, city, *_ in by_hand.NEW_SITES}), len(by_hand.NEW_SITES))
        for source, lat, lon in [*by_hand.POINTS.values(), *(row[5:8] for row in by_hand.NEW_SITES)]:
            self.assertIn(source, ("archive", "overture", "address", "picture", "births"))
            # Guam lies east of the others.
            self.assertTrue(13 < lat < 72 and (-180 < lon < -64 or lon > 144), (lat, lon))

    def test_what_has_closed_is_out_and_what_may_have_is_looked_at(self):
        shut = [dict(name=name, status="permanently_closed", lon=-89, lat=43) for name in ("COHEN HOME, THE", "HOLLY HOUSE")]
        lists = types.SimpleNamespace(places=[dict(one, kind="assisted_living_facility", state="WI", at=None) for one in shut], old_homes=[], zips={}, elsewhere=lambda *_: False)
        for number, name in (("13445", "COHEN HOME, THE"), ("7", "HOLLY HOUSE"), ("8", "ELM HOUSE")):
            lists.old_homes.append({**archived(name), "ID": number, "STATUS": "OPEN", "ADDRESS": "", "CITY": "", "SOURCEDATE": "", "at": None, "zip": "", "town": "", "state": "WI", "lon": -89, "lat": 43})
        left = Left()
        found = [one["name"] for one in care.assisted_living(lists, {}, str, left)]
        self.assertEqual((found, [row["name"] for row in left.look]), (["Holly House", "Elm House"], ["HOLLY HOUSE"]))


if __name__ == "__main__":
    unittest.main()
