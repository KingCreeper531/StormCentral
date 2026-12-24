"""
Tests of what scripts/build-places.py reads and cleans, with small made-up rows. Nothing is downloaded.
scripts/build-places.test.ts runs them with all the others; alone: python3 -I scripts/places/test_places.py
"""
import collections
import contextlib
import io
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.dont_write_bytecode = True

from places import names, schools  # noqa: E402
from places.addresses import address_key  # noqa: E402
from places.net import Left  # noqa: E402

try:
    import numpy  # noqa: F401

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


def school(name, metres_north, street, rank=0, pupils=300, source="nces-public"):
    row = dict(id=name, name=name, lat=39 + metres_north / 111_195, lon=-94, rank=rank, pupils=pupils, source=source)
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
            "ALPINE VIEW LODGE - DBA CIOFFI ENT.": "Alpine View Lodge",
            "ADIRONDACK MANOR HFA D.B.A. WILLOW PARK": "Willow Park",
            "GOOD SAMARITAN SOCIETY - LAS CRUCES": "Good Samaritan Society - Las Cruces",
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


if __name__ == "__main__":
    unittest.main()
