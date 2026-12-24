"""Airports open to the public that have a runway on land, from the 28-day file of the Federal Aviation Administration."""
import collections
import datetime
import re
import sys
import urllib.error
import zipfile

from .names import tidy
from .net import Left, table

URL = "https://nfdc.faa.gov/webContent/28DaySub/extra/{:%d_%b_%Y}_APT_CSV.zip"
ONE_EDITION = datetime.date(2026, 12, 24)
WORDS = {
    "MUNI": "Municipal", "RGNL": "Regional", "INTL": "International", "FLD": "Field", "MEML": "Memorial",
    "EXEC": "Executive", "NTL": "National", "ARPT": "Airport", "CNTY": "County", "CO": "County", "ARPK": "Airpark",
    "GOVT": "Government", "ST": "St.", "WM": "William", "AFLD": "Airfield",
}  # fmt: skip
SAYS_SO = re.compile(
    r"(Airport|Field|Airpark|Airfield|Airstrip|Aerodrome|Aeropark|Airbase|Air Base|Base|Strip|Airways|AAF|AFB|ARB|Airdrome|Air Park|Skyport|Jetport|Airporter|Aero|Port|Flugplatz|Spaceport|Air Ranch|Air Center)( #?\d+)?$"
)
STATES = set(
    """AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR
    PA RI SC SD TN TX UT VT VA WA WV WI WY PR VI GU MP AS""".split()
)


def airport_name(names, name):
    name = tidy(name)
    town, *honors = (part.strip() for part in name.split("/"))
    # "TOWN MUNI/SOMEBODY FLD": the second is an honorary name.
    if len(honors) == 1 and len(town) > 3 and re.search(r"(FLD|FIELD|AIRPORT|AIRPARK|AIRFIELD|MEML|MEMORIAL)\)?$", honors[0]):
        name = town
    name = re.sub(r"\bMC (?=[A-Z])", "MC", name)
    name = names.write(re.sub(r"[^\s/()-]+", lambda word: WORDS.get(word[0], word[0]).upper(), name))
    return name if SAYS_SO.search(name.rstrip(")")) else name + " Airport"


def newest(work, today):
    """The file in effect today, or the one before when it is late, and its date. (The next one is out weeks ahead.)"""
    day = ONE_EDITION + datetime.timedelta((today - ONE_EDITION).days // 28 * 28)
    for edition in (day, day - datetime.timedelta(28)):
        try:
            return work.save(URL.format(edition)), edition
        except urllib.error.HTTPError:
            pass
    sys.exit(f"No airport file at {URL.format(day)}")


def read(work, names):
    file, edition = newest(work, datetime.date.today())
    archive = zipfile.ZipFile(file)
    # The longest runway on land. H1 is a pad for helicopters.
    runway = collections.Counter()
    for row in table(archive.open("APT_RWY.csv"), "latin-1"):
        if not row["RWY_ID"].startswith("H") and "WATER" not in row["SURFACE_TYPE_CODE"]:
            runway[row["SITE_NO"]] = max(runway[row["SITE_NO"]], int(row["RWY_LEN"] or 0))
    rows = list(table(archive.open("APT_BASE.csv"), "latin-1"))
    work.rows("Airports", len(rows), edition, URL.format(edition))
    left, places = Left(), []
    for row in rows:
        if row["SITE_TYPE_CODE"] != "A":
            left["heliport, seaplane base, glider, ultralight or balloon port"] += 1
        elif row["STATE_CODE"] not in STATES:
            left["another country"] += 1
        elif row["FACILITY_USE_CODE"] != "PU":
            left["private"] += 1
        elif row["ARPT_STATUS"] != "O":
            left["closed"] += 1
        elif not runway[row["SITE_NO"]]:
            left["no runway"] += 1
        else:
            name, lat, lon = airport_name(names, row["ARPT_NAME"]), float(row["LAT_DECIMAL"]), float(row["LONG_DECIMAL"])
            places.append(dict(id=row["ARPT_ID"], name=name, lat=lat, lon=lon, state=row["STATE_CODE"], source="faa", year=edition.year))
    return places, left
