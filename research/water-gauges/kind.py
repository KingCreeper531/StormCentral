import json, re, html
CUT = r"\b(AT|NR|NEAR|ABOVE|ABV|AB|BELOW|BLW|BLO|BL|BEL|DS|US|OUTLET|OUTFLOW|TAILWATER|T/W|TW|BY|@|\d+(\.\d+)?\s*(MI\s*)?[NSEW]{1,3})\b.*"
KIND = {"river": r"RIVER|RIV|RVR|R|CREEK|CR|CK|CRK|CRREEK|BROOK|BRANCH|BR|FORK|FK|RUN|BAYOU|CANAL|SLOUGH|DITCH|STREAM|PRONG|ARROYO|RIO|COULEE|SPRINGS?",
        "lake": r"LAKE|LK|RESERVOIR|RESV|RSVR|RSVOIR|RES|FOREBAY|POND", "salt": r"BAY|HARBOR|HBR|OCEAN|SOUND|INLET|GULF OF|ESTUARY|LAGOON|STRAIT|PIER|ICWW|JETTY"}
W = re.compile(r"\b(?:" + "|".join(f"(?P<{k}>{v})" for k, v in KIND.items()) + r")\b\.?")
def kind(name):
    n = html.unescape(name).upper(); town = n.split(" - ", 1)
    n = town[-1]; head = re.sub(CUT, "", n)   # "Town - Water"
    for part in (head,) if len(town) > 1 else (head, n):
        m = list(W.finditer(part))
        if m: return (m[-1] if part is head else m[0]).lastgroup
    return None
if __name__ == "__main__":
    names = json.load(open("names.json")); by = {}
    for i, (n, *_) in names.items(): by.setdefault(kind(n), []).append(n)
    for k, v in by.items(): print(k, len(v), v[::max(1, len(v) // 22)][:22])
