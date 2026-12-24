"""How names are written. The lists have many in CAPITALS only, shortened or cut off."""
import collections
import re
import unicodedata

UPPER = set(
    """HS MS ES JHS SHS JSHS IS PS CS PCS ECC ELC ALC ISD USD CUSD CCSD UISD ROP CTE BOCES DAEP STEM STEAM KIPP
    IDEA YMCA YWCA NYC MLK JFK LBJ FDR USA US NW NE SW SE RV RVS MHP MHC KOA AFB AAF ARB USFS NAS NASA NCES BIE BIA DC
    LLC LLP LP PLC AME CME UCP ESE ESC AEA IU TLC ABC ABA ROTC JROTC VFW UAW UTPB UT TCU SMU UNC PK EC HH DHH LDS SDA
    CCD PSJA AISD""".split()
)
SMALL = set("of the and at for in on de del la las los y e a an to by".split())
SHORT = {
    "ST": "St", "MT": "Mt", "FT": "Ft", "DR": "Dr", "JR": "Jr", "SR": "Sr", "MRS": "Mrs", "MR": "Mr", "CTR": "Ctr",
    "SCH": "Sch", "WM": "Wm", "THS": "Ths", "RD": "Rd", "BLVD": "Blvd", "PKWY": "Pkwy", "LN": "Ln", "CT": "Ct", "PL": "Pl",
}  # fmt: skip
ROMAN = re.compile(r"II|III|IV|VI|VII|VIII|IX|XI|XII|XIII")
WORD = re.compile(r"[^\W_]+(?:['’][^\W_]+)*")


def has_small(text):
    return any(letter.islower() for letter in text)


def clean(text):
    """Without what nobody sees (line breaks, soft hyphens, signs that turn the writing direction) and quotes doubled by a .csv file."""
    text = "".join(" " if sign.isspace() else sign for sign in text or "" if sign.isspace() or unicodedata.category(sign)[0] != "C")
    return re.sub(r"([\"'`])\1+", r"\1", re.sub(r" +", " ", text)).strip()


def tidy(text):
    text = re.sub(r"\s+", " ", clean(text).replace("\\", "/").replace("_", " ")).strip(" ,;-/")
    return re.sub(r"\s+([,.;)])", r"\1", text)


def plain(text):
    """Only capitals and digits, to compare names."""
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode().upper().replace("'", "")
    return re.sub(r"[^A-Z0-9]+", " ", text).strip()


THE = re.compile(r"(?<! OF)(?<! AT)(?<! IN)(?<! ON)(?<! BY)[\s,]+(?:THE|\(THE\))$", re.I)
COMPANY = re.compile(r"[ ,]+(L\.? ?L\.? ?C\.?|LL|PLLC|LLLP|INC\.?|INCORPORATED|L\.?P\.?|LTD\.?|CORP\.?|L\.L\.P\.?|LLP|P\.?C\.?|CO\.)$", re.I)


def the_first(name):
    """PAVILION AT JACKSONVILLE, THE -> THE PAVILION AT JACKSONVILLE"""
    first = THE.sub("", name)
    if first == name or re.match(r"THE\b", first, re.I):
        return first
    return f"{'The' if has_small(first) else 'THE'} {first}"


DBA = re.compile(r"[\s,(/-]*(?:\bD(?:/B/A|BA)\b|\bD\.B\.A\b\.?|(?-i:(?<=[a-z])dba(?=[A-Z ])))\)?[\s:,-]*", re.I)


def called(name):
    """The name on the door, where the list has the company's too: "Rosemary Health, LLC, Dba Rosemary House"."""
    company, *names = (part.strip(" ,;-") for part in DBA.split(name))
    door = names[-1] if names else ""
    if door.count(")") > door.count("("):
        door = door.rstrip(")").rstrip()
    # Nothing after it, one word before the list cut the name off, or the other way round: "Alpine View Lodge - Dba Cioffi Ent."
    if len(door) < 3 or company and re.search(r"^\S+ …$|\b(ENT|ENTERPRISES?|HOLDINGS?)\b\.?$", door, re.I):
        return company
    return door[0].upper() + door[1:]


def uncut(name):
    """No half word at the end of a name that a list stopped after so many letters."""
    name = name[: name.rfind(" ")] if " " in name else name
    return re.sub(r"([\s,&/-]+(of|the|and|at|for|in|on|by|with|de|del|la|a|&)?)+$", "", name.strip(), flags=re.I) + " …"


class Ends:
    """
    The words a list's names end with. Where it stopped a name after so many letters, they tell whether the last word is
    whole, and what the rest of it must be: "NURSING CENTE".
    """

    def __init__(self, names, limit, more=()):
        """`more`: other words a name may end with, like its town."""
        self.limit, self.last, self.words = limit, collections.Counter(), collections.Counter()
        for name in names:
            if len(name) < limit and (words := WORD.findall(name.upper())):
                self.last[words[-1]] += 1
                self.words.update(words)
        for name in more:
            self.words.update(WORD.findall(name.upper()))

    def whole(self, name):
        words = list(WORD.finditer(name))
        if len(name) != self.limit or not words or words[-1].end() != len(name) or THE.search(name) or COMPANY.search(name):
            return name
        end = words[-1][0].upper()
        if end.lower() in SMALL - {"la", "e", "y"}:
            return uncut(name)
        # Behind "of" comes the name of a town, not "Center".
        place = len(words) > 1 and re.search(r"\b(OF|AT|SAN|FORT)$", name[: words[-2].end()], re.I)
        known = self.words if place else self.last
        longer = {word: count for word, count in known.items() if word.startswith(end) and word != end}
        if known[end] and known[end] >= 0.1 * max(longer.values(), default=0) and not (place and longer and len(end) < 4):
            return name
        if longer:
            word, count = max(longer.items(), key=lambda pair: pair[1])
            if len(longer) == 1 and len(end) > 3 or not place and (len(end) > 2 or end == "CE") and count >= 3 and count >= 0.9 * sum(longer.values()):
                rest = word[len(end) :]
                return name + (rest.lower() if has_small(name) else rest)
            return uncut(name)
        # No name ends with it. A whole word is known from elsewhere, and half of one from what is longer.
        return name if self.words[end] or not any(word.startswith(end) for word in self.words) else uncut(name)


class Names:
    """Learns how words are written from the names with small letters, and writes the ones in CAPITALS that way."""

    def __init__(self):
        self.seen = collections.defaultdict(collections.Counter)

    def learn(self, name, first=False):
        """`first`: the first word counts too. In most names it has a capital because it is the first."""
        if has_small(name):
            for word in WORD.findall(name)[0 if first else 1 :]:
                self.seen[word.upper()][word] += 1

    def word(self, word, first, after=""):
        big = word.upper()
        if re.fullmatch(r"\d+(ST|ND|RD|TH|S)", big):
            return big.lower()
        if big[0].isdigit():
            return big
        if big == "IS" and not re.match(r"\s*\d", after):
            return "Is" if first else "is"
        if big in UPPER or ROMAN.fullmatch(big) or len(big) == 1:
            return big
        if match := re.fullmatch(r"([ODLNMT])(['’])(.{2,})", big):
            return match[1] + match[2] + self.word(match[3], True)
        if match := re.fullmatch(r"(.*?)(['’])(.*)", big):
            end = match[3].lower() if len(match[3]) <= 2 else self.word(match[3], True)
            return self.word(match[1], first) + match[2] + end
        if first and big.lower() in SMALL:
            return big.capitalize()
        if forms := self.seen.get(big):
            best, times = forms.most_common(1)[0]
            if best.isupper() and (times < 5 or len(big) > 5 or times < 0.8 * sum(forms.values())):
                best = next((form for form, _ in forms.most_common() if not form.isupper()), big.capitalize())
            if times >= 2 and not (best.islower() and (first or big.lower() not in SMALL)):
                return best
        if big.startswith("MC") and len(big) > 4:
            return "Mc" + big[2:].capitalize()
        if len(big) <= 4 and not re.search(r"[AEIOUY]", big):
            return SHORT.get(big, big)
        return big.capitalize()

    def write(self, name):
        if has_small(name):
            return name
        out, last = "", 0
        for match in WORD.finditer(name):
            gap = name[last : match.start()]
            first = not last or bool(re.search(r"[/(:]|- ", gap))
            out += gap + self.word(match[0], first, name[match.end() :])
            last = match.end()
        return re.sub(r"\b(St|Ste) (?=[A-Z])", r"\1. ", out + name[last:])


KEEP = set(
    """VA UPMC SSM HCA OSF UCI UCLA UCSF USC USA USMD UF UK UH UNC UVA VCU WVU ECU MUSC IU DMC CHI CHRISTUS TMC INC LLC
    LP PHS AFB NYC NYU SUNY AHN MHP UT UW UM TX OK LHH JFK FHN UHS LDS CGH DCH GBMC BSA UVM UNM LSU LAC NW SW
    OU EAMC CAMC ACMH PIH AMG AMC SJRH YRMC SLU ABC YMCA CCRC ALF NC AFH ALH ALP ALR ALC ACLF RCAC RCFE LTCU TCU HFA TBI
    ADL ILC
    REM VIP US AZ WI UC SE NE NY AL UAB UCF UMD IHS CAH ARH""".split()
)
# Shortened words, not letters that stand for words like SNF.
SHORTENED = set("CTR CNTR LTD NRSG NSG LVG LVNG HLTH RHB SRVS SVCS SVC BLDG SKLD SKD RTRMT CNVL MNR VLG GDNS TWP CTRS PRKS TRS RSPD CRK SRVCS SRV MGMT HTS SQ BLDNG NWST".split())

# Letters with a space between them that are one word: "O U MEDICAL CENTER". Not somebody's, like "T J SAMSON".
APART = re.compile(r"\b(O U|S U N Y|P H S)\b")
# Capitals inside a word, as they write it themselves.
OWN = {name.lower(): name for name in """AdventHealth MedStar UnityPoint MercyOne WellSpan HonorHealth HealthOne CommonSpirit
    CentraCare FirstHealth UCHealth UChicago UofL""".split()}
OWN_WORDS = re.compile(rf"\b({'|'.join(OWN)})\b", re.I)
# These don't read as words at all.
SPELLED = {
    "CHILDRENS": "CHILDREN'S", "HSP": "HOSPITAL", "MDL": "MEDICAL", "GRP": "GROUP", "CMP": "CAMPUS", "HGHTS": "HEIGHTS", "HRT": "HEART",
    "CNV": "CONVALESCENT",
}  # fmt: skip


def in_capitals(word):
    """Whether care_name() leaves a word of a name in CAPITALS alone."""
    letters = re.sub(r"[^A-Z]", "", word)
    if letters in KEEP or ROMAN.fullmatch(letters) or re.fullmatch(r"[A-Z]\.?|([A-Z]\.){2,}", word):
        return True
    # SNF, CBRF, HCC: no word has no vowel.
    return bool(re.fullmatch(r"\W*[A-Z]{2,5}\W*", word)) and not re.search(r"[AEIOUY]", letters) and letters not in SHORTENED and letters not in SHORT


def care_name(name):
    """NORMAN REGIONAL HOSPITAL, LLC -> Norman Regional Hospital; PAVILION AT JACKSONVILLE, THE -> The Pavilion at Jacksonville"""
    name = called(clean(name).strip(" ,-"))
    # "BRADFORD HOME, LLC, THE", and "CHALET AT OLD CUTLER (THE), LLC"
    for _ in range(2):
        name = COMPANY.sub("", the_first(name)).strip(" ,-")
    # MC CAMEY HOSPITAL; behind a name MC is memory care.
    name = re.sub(r"^MC (?=[A-Z]{4,}\b(?!.*[a-z]))(?!PROPERTIES)", "MC", re.sub(r"\bFT (?=[A-Z][a-z])", "Fort ", name))
    if has_small(name):
        return OWN_WORDS.sub(lambda word: OWN[word[0].lower()], name)
    name = WORD.sub(lambda word: SPELLED.get(word[0], word[0]), APART.sub(lambda letters: letters[0].replace(" ", ""), name))
    out = []
    for word in name.split(" "):
        if not in_capitals(word):
            # SNF/DP, ELDERLY-ALH
            parts = [part if in_capitals(part) and len(part) > 1 else part.lower() for part in re.split(r"([-/])", word)]
            word = re.sub(r"(^|[-/])([(\"']*)([a-z])", lambda m: m[1] + m[2] + m[3].upper(), "".join(parts))
            word = re.sub(r"\bMc([a-z])|\bO'([a-z])", lambda m: m[0][:2] + (m[1] or m[2]).upper(), word)
            if out and word.lower() in SMALL - {"e", "a", "an"}:
                word = word.lower()
        out.append(word)
    name = re.sub(r"\bl(a|as|os) (?=Vegas|Cruces|Animas|Angeles|Alamos|Gatos|Banos|Grange|Jolla|Crosse|Porte|Mesa|Habra|Junta|Puente|Quinta)\b", r"L\1 ", " ".join(out))
    # An emergency room on its own, "EDMOND-ER".
    return re.sub(r"-Er$", "-ER", OWN_WORDS.sub(lambda word: OWN[word[0].lower()], name))
