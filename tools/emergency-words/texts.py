"""Splits the loaded products into segments with the word emergency. One row a segment."""
import glob, re, sys
import pandas as pd
WORD = re.compile("emergency", re.I)
VTEC = re.compile(r"/([OTEX])\.(NEW|CON|EXA|EXT|EXB|UPG|CAN|EXP|COR|ROU)\.([A-Z]{4})\.([A-Z]{2})\.([A-Z])\.(\d{4})\.(\d{6}T\d{4}Z)-(\d{6}T\d{4}Z)/")
def rows():
    seen, out = set(), []
    for f in sorted(glob.glob("raw/*.txt")):
        for p in open(f, encoding="utf-8", errors="replace", newline="").read().replace("\r", "").split("\x01"):
            p = p.replace("\x03", "").strip("\n ")
            if not WORD.search(p): continue
            head = re.search(r"^([A-Z]{4}\d{2}) ([A-Z]{4}) (\d{6})(?: ([A-Z]{3}))?\s*\n([A-Z0-9]{4,6})", p, re.M)
            if p in seen: continue
            seen.add(p)
            segs = re.split(r"\n\$\$", p)
            top = ""
            for i, g in enumerate(segs):
                if not WORD.search(g): continue
                v = VTEC.findall(g)
                out.append(dict(file=f[4:-4], pil=head[5] if head else "", center=head[2] if head else "", ddhhmm=head[3] if head else "", cor=(head[4] or "") if head else "", seg=i, nseg=len(segs), vtec=";".join(".".join(x) for x in v), text=g.strip("\n"), product=p))
    return pd.DataFrame(out)
if __name__ == "__main__":
    q = rows(); q.to_parquet("segments.parquet"); print(len(q), "segments of", q["product"].nunique(), "products"); print(q.file.str[:3].value_counts().to_dict())
