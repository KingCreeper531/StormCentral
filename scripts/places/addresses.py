"""Street addresses and names that different lists write in different ways, made comparable."""
import collections
import difflib
import re
import unicodedata


def words(text):
    """"A B, C D" -> {"A": "B", "C": "D"}"""
    return dict(pair.split() for pair in text.replace("\n", ",").split(",") if pair.strip())


# The Postal Service's short forms, and what else is written for them.
SHORT = words(
    """STREET ST, STR ST, AVENUE AVE, AV AVE, AVEN AVE, ROAD RD, DRIVE DR, DRV DR, BOULEVARD BLVD, BOUL BLVD, LANE LN
    COURT CT, CIRCLE CIR, CIRC CIR, PLACE PL, PLAZA PLZ, PARKWAY PKWY, PKY PKWY, PARKWY PKWY, PKW PKWY, HIGHWAY HWY
    HIWAY HWY, HGWY HWY, HYW HWY, HWAY HWY, TERRACE TER, TERR TER, TRAIL TRL, TURNPIKE TPKE, TPK TPKE, SQUARE SQ
    EXPRESSWAY EXPY, EXPWY EXPY, EXPWAY EXPY, FREEWAY FWY, CENTER CTR, CENTRE CTR, CROSSING XING, EXTENSION EXT
    ALLEY ALY, ROUTE RTE, RT RTE, COVE CV, POINT PT, PIKES PIKE, CAUSEWAY CSWY, MOUNT MT, FORT FT, HEIGHTS HTS
    JUNCTION JCT, GROVE GRV, RIDGE RDG, CREEK CRK, VALLEY VLY, VIEW VW, MANOR MNR, ESTATES ESTS, BYPASS BYP
    SPRINGS SPGS, GARDENS GDNS, HARBOR HBR, HILLS HLS, HILL HL, ISLAND IS, LAKE LK, MEADOWS MDWS, VILLAGE VLG
    BROOK BRK, SAINT ST, SAINTS STS"""
)
KINDS = set(
    """ST AVE RD DR BLVD LN CT CIR PL PLZ PKWY TER TRL TPKE SQ EXPY FWY WAY LOOP EXT ALY CV HWY XING BYP PIKE CTR PT RDG
    HTS VW RUN PATH ROW WALK PASS HL HLS""".split()
)
DIRECTIONS = words("NORTH N, SOUTH S, EAST E, WEST W, NORTHEAST NE, NORTHWEST NW, SOUTHEAST SE, SOUTHWEST SW")
DIRECTIONS |= {short: short for short in DIRECTIONS.values()}
NUMBERS = {word: str(n) for n, word in enumerate("ONE TWO THREE FOUR FIVE SIX SEVEN EIGHT NINE TEN".split(), 1)}
ORDINALS = {
    word: str(n)
    for n, word in enumerate(
        """FIRST SECOND THIRD FOURTH FIFTH SIXTH SEVENTH EIGHTH NINTH TENTH ELEVENTH TWELFTH THIRTEENTH FOURTEENTH
        FIFTEENTH SIXTEENTH SEVENTEENTH EIGHTEENTH NINETEENTH TWENTIETH""".split(),
        1,
    )
}
INSIDE = re.compile(
    r"\b(STE|SUITE|SUITES|UNIT|BLDG|BUILDING|APT|ROOM|RM|FLOOR|FLR|FL|LOBBY|WING|DEPT|MAIL STOP|MS|MSC|SLOT|LOT|LEVEL|TOWER)\b.*$"
)
MAILBOX = re.compile(r"\bP\.?\s*O\.?\s*(BOX|DRAWER)\s*#?\s*[\w-]*|\bBOX\s+[A-Z]?-?\d+\b|\bPOST OFFICE BOX\s*\w*")
# "County Road", "State Highway", "U.S. Route" and so on, each one way.
ROADS = [
    (r"\b(DR |DOCTOR |REV )?(M L KING|MARTIN LUTHER KING|MARTIN L KING|ML KING|MLK)( JR| JUNIOR)?\b", "MLK"),
    (r"\bCOUNTY (RD|ROAD|HWY|RTE)\b", "CR"),
    (r"\b(STATE|ST) (RD|ROAD|HWY|RTE)\b", "HWY"),
    (r"\b(SR|SH|STATE HWY|ST HWY|HWY HWY)(?= ?\d)", "HWY"),
    (r"\b(INTERSTATE( HWY)?|IH)(?= ?\d)", "I"),
    (r"\b(US|OLD US) (HWY|RTE)?\s*(?=\d)", "HWY "),
    (r"\bRTE\b", "HWY"),
]

Street = collections.namedtuple("Street", "number name directions kind")


def capitals(text):
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode().upper()
    return re.sub(r"\s+", " ", text).strip()


def with_number(text):
    """The part of an address that has the house number: "Mercy Tower, 1108 Ross Clark Circle, Suite 4"."""
    for part in re.split(r"[,;/()]| - ", text):
        part = part.strip()
        part = re.sub(r"^(\d+)([NSEW])\s", r"\1 \2 ", part)
        part = re.sub(r"^(\d+) - ?(\d+)\s", r"\1-\2 ", part)
        part = re.sub(r"^(\d+)-([A-Z])\s", r"\1\2 ", part)
        part = re.sub(r"\b([NS]) ([EW])\b", r"\1\2", part)
        begin, _, rest = part.partition(" ")
        if begin in NUMBERS and rest and not rest.startswith("HUNDRED"):
            part = f"{NUMBERS[begin]} {rest}"
        if rest and re.match(r"(#?\d+[A-Z]?(-\d+)?|[NSEW]\d+[NSEW]?\d*)\s", part):
            return part
    # "Fort Carson MEDDAC 1650 Cochrane Cir", but not a number of a road or a mile.
    match = re.search(r"\b(\d{2,5} (?!MILE|KM|AND\b|INT)[A-Z]{3}.*)", text)
    if match and not re.search(r"\b(KM|MILEPOST|MILE|HWY|HIGHWAY|ROUTE|CARR|MP)\b", text):
        return match[1]
    return None


def street(text):
    """"1108 Ross Clark Circle, Suite 4" -> Street("1108", "ROSS CLARK", "", "CIR"). None: no house number in it."""
    text = re.sub(r"['.]", "", MAILBOX.sub(" ", capitals(text)))
    text = with_number(re.sub(r"\bU S\b", "US", text))
    if not text:
        return None
    text = INSIDE.sub("", re.sub(r"^\d+ MDG (?=\d)", "", text)).strip().replace("#", "")
    number, *rest = re.sub(r"[^A-Z0-9 -]", " ", text).split() or [""]
    if not rest:
        return None
    # 196-198 is a range, 111-29 (Queens) is one number.
    if match := re.fullmatch(r"(\d+)-(\d+)", number):
        number = match[1] if int(match[2]) >= int(match[1]) else match[1] + match[2]
    number = re.sub(r"^0+(?=\d)", "", re.sub(r"^(\d+)[A-Z]$", r"\1", number))
    if re.fullmatch(r"\d/\d", rest[0]) and len(rest) > 1:
        rest = rest[1:]
    rest = [word for part in rest for word in part.split("-") if word]
    if not rest:
        return None
    # "West St" is a street called West.
    named_for = len(rest) == 2 and SHORT.get(rest[1], rest[1]) in KINDS
    directions, name, kind = set(), [], ""
    for i, word in enumerate(rest):
        word = re.sub(r"^(\d+)(ST|ND|RD|TH)$", r"\1", ORDINALS.get(word, word))
        if word in DIRECTIONS and len(rest) > 1 and not (i == 0 and named_for):
            directions.add(DIRECTIONS[word])
        else:
            name.append(SHORT.get(word, word))
    if len(name) > 1 and name[-1] in KINDS:
        kind = name.pop()
    name = " ".join(name)
    for written, one_way in ROADS:
        name = re.sub(written, one_way, name)
    return Street(number, name, " ".join(sorted(directions)), kind)


def joined(name):
    return name.replace(" ", "")


# "NC-801" and "NC HIGHWAY 801" are "HIGHWAY 801". NE is a direction.
STATE_ROAD = re.compile(
    r"(AK|AL|AR|AZ|CA|CO|CT|DE|FL|GA|HI|IA|ID|IL|IN|KS|KY|LA|MA|MD|ME|MI|MN|MO|MS|MT|NC|ND|NH|NJ|NM|NV|NY|OH|OK|OR|PA|PR|RI|SC|SD|TN|TX|UT|VA|VT|WA|WI|WV|WY)"
    r" (HWY\s+)?(?=\d)"
)


def road(name):
    match = STATE_ROAD.match(name)
    return joined("HWY " + name[match.end() :] if match else name)


def same_street(a, b):
    """2: the same address. 1: a direction or the kind of street is missing in one, or the kind is another. 0: not."""
    if not a or not b or a.number != b.number or joined(a.name) != joined(b.name) and road(a.name) != road(b.name):
        return 0
    if a.directions == b.directions and a.kind == b.kind:
        return 2
    return 0 if a.directions and b.directions and a.directions != b.directions else 1


def close_street(a, b):
    """The same house number on nearly the same street, one of them mistyped (HEROS WAY, HEROES WAY)."""
    if not a or not b or a.number != b.number:
        return False
    a, b = joined(a.name), joined(b.name)
    short = min(len(a), len(b))
    if short < 4:
        return False
    return difflib.SequenceMatcher(None, a, b).ratio() >= 0.8 or short >= 5 and (a.startswith(b) or b.startswith(a))


STOP = set("THE A AN OF AT AND INC LLC LP LTD CO CORP CORPORATION COMPANY FOR IN BY DBA PC PLLC L C".split())
COMMON = set(
    """HOSPITAL HOSPITALS MEDICAL CENTER CENTRE CTR HEALTH HEALTHCARE CARE SYSTEM REGIONAL COUNTY COMMUNITY MEMORIAL
    GENERAL CAMPUS CLINIC NURSING HOME REHABILITATION REHAB SKILLED FACILITY LIVING ASSISTED SENIOR MANOR VILLAGE
    RESIDENCE SERVICES HOUSE HOMES NURSINGHOME SNF""".split()
)
SPELLED = {"SAINT": "ST", "MT": "MOUNT", "CTR": "CENTER", "HOSP": "HOSPITAL", "MED": "MEDICAL", "CHILDREN": "CHILDRENS", "CHILDRENS": "CHILDRENS"}


def name_words(name):
    name = re.sub(r"['.]", "", capitals(name).replace("&", " AND "))
    return {SPELLED.get(word, word) for word in re.sub(r"[^A-Z0-9 ]", " ", name).split()} - STOP


def weight(words):
    return sum(0.25 if word in COMMON else 1 for word in words)


def alike(a, b):
    """How alike two names are, 0 to 1. Words that many have, like "hospital" and "medical center", count little."""
    a, b = name_words(a), name_words(b)
    if not a or not b:
        return 0
    both = weight(a & b)
    return both / max(0.01, min(weight(a), weight(b))) if both >= 1 or a == b else both / max(weight(a), weight(b))


# A simpler and stricter key, for lists that write their own addresses much the same way.
KEY = words(
    """STREET ST, AVENUE AVE, AV AVE, ROAD RD, DRIVE DR, BOULEVARD BLVD, LANE LN, COURT CT, PLACE PL, PARKWAY PKWY
    PKY PKWY, HIGHWAY HWY, CIRCLE CIR, TERRACE TER, TRAIL TRL, TR TRL, SQUARE SQ, NORTH N, SOUTH S, EAST E, WEST W
    NORTHEAST NE, NORTHWEST NW, SOUTHEAST SE, SOUTHWEST SW, ROUTE RTE, RT RTE, COUNTY CO, SAINT ST, FIRST 1ST
    SECOND 2ND, THIRD 3RD, FOURTH 4TH, FIFTH 5TH, SIXTH 6TH, SEVENTH 7TH, EIGHTH 8TH, NINTH 9TH, TENTH 10TH"""
)


def address_key(text):
    """An address to compare with others of the same list. None: a mailbox, no house number, or nothing."""
    text = (text or "").upper().strip()
    if re.match(r"(P\.? ?O\.? ?BOX|BOX|PO DRAWER|PMB)\b", text):
        return None
    text = re.sub(r"[.,'()]", "", re.sub(r"#.*$", "", text))
    text = re.sub(r"[^A-Z0-9]+", " ", text).strip()
    text = re.sub(r"\b(STE|SUITE|UNIT|APT|RM|ROOM|BLDG|BUILDING|FLOOR|FL|TRLR|PORTABLE|LOT|SPC|SPACE)\b.*$", "", text).strip() or text
    key = " ".join(KEY.get(word, word) for word in text.split())
    return key if re.search(r"\d", key) else None
