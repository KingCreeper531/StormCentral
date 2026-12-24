"""
Schools, from the National Center for Education Statistics (nces.ed.gov).

Public ones: every year's points (EDGE) and directory (Common Core of Data). Private ones: a survey every second year.
One building is one place: two signs on one roof would read as two schools hit.
"""
import csv
import io
import json
import re
import sys

from .addresses import address_key
from .by_hand import CLOSED_SCHOOLS
from .names import Ends, called, plain, the_first, tidy
from .near import Near
from .net import Left, dbf, fetch, member, table
from .overture import MARKED
from .where import NUMBERS

NCES = "https://nces.ed.gov"
EDGE = NCES + "/programs/edge/data"

# An ordinary school that only its name keeps out: they are printed, to look through after every new edition.
NOT_A_SCHOOL = {
    "online only": r"\bVIRTUAL|\bONLINE\b|\bCYBER (ACADEMY|CS|CHARTER|SCHOOL|HIGH)|\bE-?LEARNING|\bE-?ACADEMY|\bE-?SCHOOL|CONNECTIONS ACADEMY|DISTANCE (LEARN|ED)",
    "teaching at home": r"HOME ?-?BOUND|HOSPITAL ?(/|AND|&)? ?HOME|HOME ?-?SCHOOL|HOME (INSTRUCTION|STUDY)|INDEPENDENT STUDY|CREDIT RECOVERY|OUT[- ]OF[- ]DISTRICT|\bTUITION\b|SHARED TIME|\bITINERANT\b|^EARLY ?ON\b",
    "jail or hospital": r"CORRECTION|\bCORR(ECTIONAL)? (CTR|CENTER|FAC)|DETENTION|DETENT\b|\bJAIL\b|\bPRISON\b|JUVENILE|PENITENT|\bJDC\b|\bJ ?J ?A ?E ?P\b|PSYCHIATRIC|\bHOSPITAL\b"
    r"|\bSECURE\b|\bYDC\b|\bTJJD\b|\bDJJ\b|\bDOC:|SHERIFF|PROBATION|YOUTH (FORESTRY|FACILITY|CORR|SERVICES? CENTER|DEVELOPMENT (CENTER|CAMPUS|CAMP))",
    "adults": r"\bADULTS?\b|(?<!DAY AND )\b(EVENING|NIGHT) (SCHOOL|HIGH|ACADEMY|PROGRAM)",
}
NOT_A_SCHOOL = {why: re.compile(pattern, re.I) for why, pattern in NOT_A_SCHOOL.items()}
BUILDING = re.compile(r"SCHOOL|\bSCH\b|CENTER|\bCTR\b|ACADEMY|\bACAD\b|ELEM|MIDDLE|HIGH|\b[EMH]S\b|CAMPUS|HOUSE|COLLEGE|INSTITUTE", re.I)
PROGRAM = re.compile(r"SERVICES?\b|\bSVCS?\b|PROGRAMS?\b|\bPROG\b|PLACEMENT|CONTRACT|SPECIAL ED|\bSPED\b|\bSP ED\b|TRANSITION|EXTENDED|HOMELESS|ECSE", re.I)
OPEN = {"1", "3", "4", "5", "8"}  # open, new, added, changed agency, reopened; not closed, inactive or future
RANK = {"1": 0, "3": 1, "2": 2, "4": 3}  # regular, career, special education, alternative: the first names the place

# Named after a place that is called something Home, not for teaching there: Pleasant Home and Highland Home in Alabama, and
# Hawks Home in Montana.
CALLED_HOME = {"010093000361", "010096000367", "301328001095"}

# Schools on military bases are in no list after 2015-16. These of that list still stand: a school of the same name was
# within 400 m in Overture's places of December 2026, or a satellite picture shows it. 21 others moved, closed or had a
# wrong point.
ON_BASES = """630001600052 630001600053 630001600054 630001600056 630001600057 630001600058 630001600070 630001600224
630001700022 630001700023 630001700044 630001700204 630001800001 630001800003 630001800004 630001800005 630001800007
630001800008 630001800009 630001900016 630001900018 630002000026 630002000195 630002001731 630002001735 630002001737
630002001761 630002001763 630002001766 630002100024 630002100035 630002100036 630002100037 630002200013 630002200014
630002200021 630002200061 630002200065 630002200223""".split()

# What the lists shorten, as whole words.
WORDS = [
    (r"\bH ?\.? S\b\.?(?! [A-Z]\b)", "High School"), (r"\bJ H S\b", "Junior High School"), (r"\bJ H\b", "Junior High"),
    (r"\bM S\b(?! [A-Z]\b)", "Middle School"), (r"(?<=[A-Z] )CO\b\.?(?! OP)", "County"), (r"\bFT\b\.?", "Fort"),
    (r"\bE L C\b", "ELC"), (r"\bD A E P\b", "DAEP"), (r"\bA E P\b", "AEP"), (r"\bE C C\b", "ECC"), (r"\bP K\b", "PK"),
    (r"(?i:\bEL SCH\b\.?)", "Elementary School"), (r"(?<=\w )EL$", "Elementary"),
    (r"(?i:(?<=\w )EL(?= (AND|MIDDLE|NORTH|SOUTH|EAST|WEST|CAMPUS|MAGNET|SCHOOL|#|\()))", "Elementary"),
    (r"(?i:\bELEM\b\.?)", "Elementary"), (r"(?i:\bSCH\b\.?)", "School"), (r"(?<=\w )INT$", "Intermediate"),
    (r"(?<=\w )PRI$", "Primary"), (r"(?i:\bCTR\b\.?)", "Center"), (r"(?i:\bACAD\b\.?)", "Academy"),
    (r"(?i:\bCHTR\b\.?)", "Charter"), (r"\bALTER\b\.?", "Alternative"), (r"\bCHILD\. ", "Childhood "),
    (r"\bED\. ", "Education "), (r"\bVOC\b\.?", "Vocational"),
]  # fmt: skip


def school_name(names, name):
    # The directory loses commas and & signs and leaves two spaces: "Ward  J Elem School" was "Ward, J", and
    # "KENNETT CAREER  TECH. CTR." was "CAREER & TECH.".
    name = re.sub(r"^([A-Za-z' -]+?) {2}((?:[A-Z] )+)(?=\w)", r"\2\1 ", name.strip())
    name = re.sub(r"\b(CAREER|CHILD\.|TECH\.) {2}(?=TECH|ED|CAREER)", r"\1 & ", name, flags=re.I)
    # A dash or an apostrophe that didn't survive: "Legacy Traditional School ? Gilbert", "LEE?S SUMMIT".
    name = re.sub(r"(?<=[A-Za-z])\?(?=S\b)", "'", re.sub(r" \? ", " - ", name), flags=re.I)
    name = re.sub(r"(?<=\w)\?(?=\w)", " - ", name)
    name = called(tidy(name))
    # "ST ANN S SCHOOL"
    name = re.sub(r"(?<=[A-Z]{3}) S (?=(SCHOOL|ACADEMY|CATHOLIC|LUTHERAN|EPISCOPAL|PAROCHIAL|REGIONAL|CHRISTIAN|MONTESSORI|PRESCHOOL)\b)", "'S ", name)
    if "(" in name and ")" not in name:
        name = name[: name.index("(")].strip()
    name = the_first(re.sub(r"[\s,-]+(INC|LLC|L\.L\.C|CORP|LTD)\.?$", "", name, flags=re.I))
    for short, long in WORDS:
        name = re.sub(short, long.upper() if name.isupper() else long, name)
    return names.write(name) or None


def why_not(name):
    return next((why for why, pattern in NOT_A_SCHOOL.items() if pattern.search(name)), None)


def newest():
    """The newest school year of the public points ("2526"), the years of the private ones, and the directory's files."""
    page = re.sub(r"<!--.*?-->", "", fetch(NCES + "/programs/edge/Geographic/SchoolLocations").decode("utf-8", "replace"), flags=re.S)
    public = max(re.findall(r"EDGE_GEOCODE_PUBLICSCH_(\d{4})\.zip", page), key=lambda years: int(years[:2]))
    private = sorted(set(re.findall(r"EDGE_GEOCODE_PRIVATESCH_(\d{4})\.zip", page)), reverse=True)
    listed = json.dumps(json.loads(fetch(NCES + "/ccd/datatables/api/File/2/7/0/0/0/0")))
    files = {}
    for url, number in re.findall(rf"(https://nces\.ed\.gov/ccd/Data/zip/ccd_sch_(\d+)_{public}_\w+\.zip)", listed):
        files[number] = max(files.get(number, ""), url)
    if missing := {"029", "052", "129"} - {*files}:
        sys.exit(f"The directory of public schools for {public} has no files {sorted(missing)} at {NCES}/ccd/files.asp")
    return public, private, files


def pupils(work, url):
    """{school: how many pupils}, out of a very large file. Only the totals stay in the work folder."""
    kept = work.folder / (re.sub(r"\W+", "-", url.rsplit("/", 1)[-1]) + ".json")
    if not kept.exists():
        big, totals = work.save(url), {}
        with member(big, ".csv") as lines:
            head = next(csv.reader([lines.readline().decode("utf-8-sig")]))
            for line in lines:
                if b",Education Unit Total," in line:
                    row = dict(zip(head, next(csv.reader([line.decode("utf-8", "replace")]))))
                    count = row["STUDENT_COUNT"].strip()
                    totals[row["NCESSCH"]] = int(count) if count.isdigit() else None
        kept.write_text(json.dumps(totals))
        big.unlink()
    return json.loads(kept.read_text())


def school_points(lines, url="the file"):
    """
    The rows of the public schools' points, which have no names for the columns. A name with a | in it stands in quotes:
    "Impact | Salish Sea Elementary". Reading past the quotes once put that school into the Indian Ocean.
    """
    rows = list(csv.reader(lines, delimiter="|"))
    if odd := [row for row in rows if len(row) != 23 or not re.fullmatch(r"-?\d+\.\d+", row[12]) or not re.fullmatch(r"-?\d+\.\d+", row[13])]:
        sys.exit(f"{url}: {len(odd)} rows aren't built as they were, like {odd[0]}")
    return rows


def public_schools(work, names, left, year, files):
    begin = 2000 + int(year[:2])
    directory = {row["NCESSCH"]: row for row in table(member(work.save(files["029"]), ".csv"))}
    work.rows("Public schools, directory", len(directory), year, files["029"])
    online = {row["NCESSCH"]: row["VIRTUAL"] for row in table(member(work.save(files["129"]), ".csv"))}
    work.rows("Public schools, kinds", len(online), year, files["129"])
    count = pupils(work, files["052"])
    work.rows("Public schools, pupils", len(count), year, files["052"])
    for row in directory.values():
        names.learn(row["SCH_NAME"])
        names.learn(row["LCITY"], first=True)
        names.learn(row["LEA_NAME"], first=True)

    url = f"{EDGE}/EDGE_GEOCODE_PUBLICSCH_{year}.zip"
    with member(work.save(url), ".txt") as lines:
        points = school_points(io.TextIOWrapper(lines, encoding="utf-8", errors="replace", newline=""), url)
    work.rows("Public schools, points", len(points), year, url)
    schools = []
    for point in points:
        number, lat, lon = point[0], float(point[12]), float(point[13])
        row = directory.get(number)
        if not row:
            left["public: not in the directory"] += 1
            continue
        name, kind, many = row["SCH_NAME"], row["SCH_TYPE"], count.get(number)
        if row["SY_STATUS"] not in OPEN or row["UPDATED_STATUS"] not in OPEN:
            why = "closed, inactive or not open yet"
        elif online.get(number) == "FULLVIRTUAL":
            why = "online only"
        elif row["LEVEL"] == "Adult Education":
            why = "adults"
        elif not (lat and lon):
            why = "no point"
        elif why := None if number in CALLED_HOME else why_not(name):
            pass
        # Career and special education centers report 0: their pupils count at another school.
        elif many == 0 and kind in ("1", "4"):
            why = "no pupils"
        # A row for the pupils a district teaches somewhere else, not a building.
        elif kind in ("2", "4") and (many or 0) < 10 and not BUILDING.search(name) and (many == 0 or PROGRAM.search(name)):
            why = "a program without a building of its own"
        if why:
            left["public: " + why] += 1
            if why in NOT_A_SCHOOL and kind == "1" and (many or 0) >= 100 and online.get(number) in ("NOTVIRTUAL", "MISSING"):
                left.look.append({"why": f"ordinary school, but {why}", "id": number, "name": name, "pupils": many, "address": f"{row['LCITY']}, {row['LSTATE']}"})
            continue
        rank = RANK.get(kind, 3) + (0.5 if row["LEVEL"] == "Prekindergarten" else 0)
        schools.append(
            dict(id=number, name=name, lat=lat, lon=lon, state=row["LSTATE"], town=row["LCITY"], street=row["LSTREET1"], zip=row["LZIP"][:5], rank=rank, pupils=many or 0, source="nces-public", year=begin)
        )

    old = {row["NCESSCH"]: row for row in dbf(member(work.save(EDGE + "/EDGE_GEOCODE_PUBLICSCH_1516.zip"), ".dbf"))}
    for number in ON_BASES:
        row = old[number]
        name = re.sub(r"\bMidd$", "Middle School", re.sub(r"\b(S|Sc|Sch|Scho|Schoo)$", "School", row["NAME"]))
        schools.append(dict(id=number, name=name, lat=float(row["LAT1516"]), lon=float(row["LON1516"]), state=NUMBERS[row["STFIP15"]], town="", street="", zip="", rank=0, pupils=0, source="nces-public", year=2015))
    return schools


def private_schools(work, closed, left, years):
    """
    A school that didn't answer the newest survey isn't in it, but the survey's frame file says it is still there: then
    its last answer counts, up to two surveys back. Closed ones and those that are no school stay out.
    """
    schools, seen, frame = [], set(), {}
    for back, year in enumerate(years[:3]):
        begin = 2000 + int(year[:2])
        if not back:
            url = f"{NCES}/surveys/pss/xls/{begin}-{year[2:]}_PSS_Frame_Data.csv"
            with work.save(url).open("rb") as file:
                frame = {row["PPIN"]: row for row in table(file)}
            work.rows("Private schools, frame", len(frame), year, url)
        url = f"{NCES}/surveys/pss/zip/pss{year}_pu_csv.zip"
        answers = {row["PPIN"].rjust(8, "0"): row for row in table(member(work.save(url), ".csv"), "latin-1")}
        places = f"{EDGE}/EDGE_GEOCODE_PRIVATESCH_{year}.zip"
        points = list(dbf(member(work.save(places), ".dbf")))
        if not back:
            work.rows("Private schools, survey", len(answers), year, url)
            work.rows("Private schools, points", len(points), year, places)
        for point in points:
            number, name = point["PPIN"].rjust(8, "0"), point["NAME"]
            answer = answers.get(number)
            if number in seen or not answer or back and frame.get(number, {}).get("ISR") != "2":
                continue
            seen.add(number)
            if answer["P425"] == "1":
                why = "in a private home"
            elif answer.get("P411") == "2":
                why = "online only"
            elif answer["P415"] == "7" or re.search(r"DAY ?CARE|CHILD ?CARE", name):
                why = "child care"
            else:
                why = why_not(name)
            if why:
                left["private: " + why] += 1
                continue
            # The columns are called LAT2324 or so.
            lat, lon = (float(next(value for key, value in point.items() if key.rstrip("0123456789") == want)) for want in ("LAT", "LON"))
            if "P" + number in CLOSED_SCHOOLS:
                left["private: closed, by hand"] += 1
                continue
            # The public schools' directory is newer than whoever says they have closed. The survey is from years ago.
            if closed.has(name, (lon, lat)):
                left.look.append({"why": MARKED, "id": "P" + number, "name": name, "address": f"{point['STREET']}; {point['CITY']}, {point['STATE']}"})
            rank = RANK["2"] if answer["P415"] == "4" else 0.2
            schools.append(
                dict(id="P" + number, name=name, lat=lat, lon=lon, state=point["STATE"], town=point["CITY"], street=point["STREET"], zip=point["ZIP"][:5], rank=rank, pupils=int(answer["NUMSTUDS"] or 0), source="nces-private", year=begin)
            )
    return schools


def one_building(a, b, away):
    """Whether two schools, the first of which names the place, are under one roof or beside each other on one campus."""
    same = a["address"] and a["address"] == b["address"]
    # A program or preschool of the school at the same address.
    beside = max(a["rank"], b["rank"]) >= 0.5 and a["source"] == b["source"]
    # A private school that got another number in a later survey. The address has to be the same: a high school and an
    # elementary school of one name are often a street apart, and one of them may not have answered this time.
    again = a["source"] == b["source"] == "nces-private" and a["year"] != b["year"] and a["plain"].split()[:2] == b["plain"].split()[:2]
    return away <= 30 or same and (away <= 100 or beside or again and away <= 400) or away <= 250 and a["plain"] == b["plain"]


def one_each(schools):
    """
    One school for each building. The others in it are compared with that one, never with each other: a high, a middle and
    an elementary school a street apart would otherwise be one through the kindergarten between them.
    """
    order = sorted(range(len(schools)), key=lambda i: (schools[i]["rank"], -schools[i]["pupils"], schools[i]["id"]))
    near = Near(order, lambda i: (schools[i]["lon"], schools[i]["lat"]))
    mains, inside = [], set()
    for i in order:
        if i in inside:
            continue
        mains.append(schools[i])
        inside.add(i)
        for away, j in near.within((schools[i]["lon"], schools[i]["lat"]), 500):
            if j not in inside and one_building(schools[i], schools[j], away):
                inside.add(j)
    return mains


def read(work, names, closed):
    """The places, and every school's (ZIP code, longitude, latitude) to check other lists with. `closed`: see overture.Closed."""
    public, private, files = newest()
    left = Left()
    schools = public_schools(work, names, left, public, files) + private_schools(work, closed, left, private)
    ends = {
        source: Ends((school["name"].strip() for school in schools if school["source"] == source), limit, {school["town"] for school in schools})
        for source, limit in (("nces-public", 60), ("nces-private", 50))
    }  # fmt: skip
    for school in schools:
        school["address"], school["plain"] = address_key(school["street"]), plain(school["name"])
    mains = one_each(schools)
    places = [
        {**{key: main[key] for key in ("id", "lat", "lon", "state", "source", "year")}, "name": school_name(names, ends[main["source"]].whole(main["name"].strip()))}
        for main in mains
    ]
    left["in one building with another"] = len(schools) - len(places)
    return places, left, [(school["zip"], school["lon"], school["lat"]) for school in schools]
