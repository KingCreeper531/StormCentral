"""Where the weather radars stand, read from their own files (one volume each). Writes radars.csv."""
import bz2, csv, struct
from common import *
B = "https://unidata-nexrad-level2.s3.amazonaws.com"
DAYS = ("2026/07/15", "2026/05/10", "2023/07/15", "2021/08/10")      # a radar silent on one day is taken from another; KCRI is the test radar beside KTLX
out, seen = [], set()
for day, r in ((d, r) for d in DAYS for r in re.findall(r"<Prefix>[\d/]*/(\w{4})/", get(f"{B}/?list-type=2&prefix={d}/&delimiter=/").decode())):
    if r[0] != "K" or r == "KCRI" or r in seen:
        continue
    seen.add(r)
    m = re.search(r"<Key>([^<]*_V06)<", (get(f"{B}/?list-type=2&prefix={day}/{r}/&max-keys=5") or b"").decode())
    d = get(f"{B}/{m[1]}", "0-900000") if m else None
    p, got = 24, None
    while d and p + 4 < len(d) and not got:
        n = abs(struct.unpack(">i", d[p:p + 4])[0])
        try:
            x = bz2.decompress(d[p + 4:p + 4 + n])
        except Exception:
            break
        k = x.find(b"RVOL")
        if k >= 0:
            got = struct.unpack(">ff", x[k + 8:k + 16])
        p += 4 + n
    if got:
        out.append((r, round(got[0], 3), round(got[1], 3)))
    else:
        print("no place for", r)
with open("radars.csv", "w") as f:
    w = csv.writer(f, lineterminator="\n"); w.writerow(["radar", "lat", "lon"]); w.writerows(out)
print(len(out), [x for x in out if x[0] in ("KTLX", "KFWS", "KBIS")])
