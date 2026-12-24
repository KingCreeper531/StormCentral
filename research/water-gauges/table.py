# Writes src/lib/feeds/water-gauges-data.ts: the gauges a year's data shows to work, with their names in plain words and the kind of water.
import html, json, pathlib, re
from kind import kind
SHORT = {"NR": "near", "ABV": "above", "AB": "above", "BLO": "below", "BLW": "below", "BL": "below", "BEL": "below", "CK": "Creek", "CRK": "Creek", "CR": "Creek", "RVR": "River", "RIV": "River", "R": "River", "LK": "Lake", "RES": "Reservoir",
         "RESV": "Reservoir", "RSVR": "Reservoir", "FK": "Fork", "HBR": "Harbor", "AT": "at", "NEAR": "near", "ABOVE": "above", "BELOW": "below", "OF": "of", "THE": "the", "AND": "and", "OUTFLOW": "outflow", "TAILWATER": "tailwater"}
KEEP = {"US", "NC", "SC", "GA", "FL", "AL", "MS", "TN", "KY", "VA", "WV", "OH", "IN", "IL", "MI", "WI", "MN", "IA", "MO", "AR", "LA", "TX", "OK", "KS", "NE", "SD", "ND", "MT", "WY", "CO", "NM", "AZ", "UT", "NV", "ID", "CA", "NY", "NJ", "PA", "NERR", "NOS", "N", "S", "E", "W", "NE", "NW", "SE", "SW", "ENE", "ESE", "NNE", "NNW", "SSE", "SSW", "WNW", "WSW", "II", "III"}
def plain(name):
    name = re.sub(r"\s+", " ", html.unescape(name).replace("|", " ")).strip(); shout = name == name.upper(); out = []
    for i, w in enumerate(name.split(" ")):
        bare = w.strip(".,()").upper()
        if bare in SHORT and (shout or w.isupper() or w in ("nr", "Nr", "Cr", "Ck", "R", "At")): w = SHORT[bare]
        elif (shout or (w.isupper() and len(bare) > 3)) and bare not in KEEP: w = re.sub(r"[A-Z][A-Z']*", lambda m: m[0][0] + m[0][1:].lower(), w)
        out.append(w[:1].upper() + w[1:] if not i else w)
    return " ".join(out)
names = json.load(open("names.json")); bad = json.load(open("bad.json")); rows = {"river": [], "lake": [], "salt": [], "": []}
for i, (n, *_) in sorted(names.items()):
    if i not in bad: rows[kind(n) or ""].append(f"{i} {plain(n)}")
body = "".join(f"  {json.dumps(k)}:\n    {json.dumps('|'.join(v), ensure_ascii=False)},\n" for k, v in rows.items())
pathlib.Path(__file__).parents[2].joinpath("src/lib/feeds/water-gauges-data.ts").write_text(f"""/**
 * Gauges whose water temperature can be believed, by the kind of water: number and name. Of 2,331 that report one, these had
 * believable values on the 15th of each month of 2026; the others were stuck, jumped, sent no temperature of water, or are
 * wells. "" is where the name doesn't tell. Made by research/water-gauges.
 */
export const WATER_GAUGES: Readonly<Record<"river" | "lake" | "salt" | "", string>> = {{
{body}}};
""", encoding="utf-8")
print({k: len(v) for k, v in rows.items()}, [r for v in rows.values() for r in v[::90]])
