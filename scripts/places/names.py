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


def tidy(text):
    text = re.sub(r"\s+", " ", (text or "").replace("\\", "/").replace("_", " ")).strip(" ,;-/")
    return re.sub(r"\s+([,.;)])", r"\1", text)


def plain(text):
    """Only capitals and digits, to compare names."""
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode().upper().replace("'", "")
    return re.sub(r"[^A-Z0-9]+", " ", text).strip()


def uncut(name, limit):
    """Some lists stop a name after so many letters. This leaves no half word at the end."""
    if len(name) < limit:
        return name
    name = name[: name.rfind(" ")] if " " in name else name
    return re.sub(r"[\s,&/-]+(of|the|and|at|for|in|de|del|la|a|&)?$", "", name.strip(), flags=re.I) + " …"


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
    LP PHS AFB NYC NYU SUNY AHN MHP UT UW UM TX OK LHH JFK FHN UHS LDS CGH DCH GBMC BSA UVM UCHICAGO UNM LSU LAC II III
    IV NW SW CAMC ACMH PIH AMG AMC SJRH YRMC SLU ABC YMCA CCRC ALF NC""".split()
)
COMPANY = re.compile(r"[ ,]+(L\.? ?L\.? ?C\.?|INC\.?|INCORPORATED|L\.?P\.?|LTD\.?|CORP\.?|L\.L\.P\.?|LLP|P\.?C\.?|CO\.)$", re.I)


def care_name(name):
    """NORMAN REGIONAL HOSPITAL, LLC -> Norman Regional Hospital"""
    name = re.sub(r"\s+", " ", (name or "").strip()).strip(" ,-")
    name = COMPANY.sub("", name).strip(" ,-")
    if has_small(name):
        return name
    out = []
    for word in name.split(" "):
        if re.sub(r"[^A-Z]", "", word) not in KEEP and not re.fullmatch(r"[A-Z]\.?|([A-Z]\.){2,}", word):
            word = re.sub(r"(^|[-/])([(\"']*)([a-z])", lambda m: m[1] + m[2] + m[3].upper(), word.lower())
            word = re.sub(r"\bMc([a-z])|\bO'([a-z])", lambda m: m[0][:2] + (m[1] or m[2]).upper(), word)
            if out and word.lower() in SMALL - {"e", "a", "an"}:
                word = word.lower()
        out.append(word)
    return " ".join(out)
