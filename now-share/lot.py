"""The hours by lot of RULE.md: {"choosing": [...], "closed": [...]}, epoch seconds."""
import datetime as D, random
Z = D.timezone.utc
A, B = (int(D.datetime(*x, tzinfo=Z).timestamp()) for x in ((2025, 12, 21), (2026, 12, 21)))
BLOCK = 8 * 86400
r = random.Random(43)
LOT = {}
for k, part in enumerate(("choosing", "closed")):
    # six hours of room at a block's end, so that no hour ahead lies in the other half
    LOT[part] = sorted(r.sample([h for h in range(A + 3 * 3600, B - 7 * 3600, 3600) if (h - A) // BLOCK % 2 == k and (h + 6 * 3600 - A) // BLOCK == (h - A) // BLOCK], 240))
