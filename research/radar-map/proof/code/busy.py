"""How many scans does our map really have to clean per minute? Counted from the store: every lowest and second scan of all 159 radars, in the busiest storm hours and in quiet ones."""
import json,re,sys,urllib.request
from concurrent.futures import ThreadPoolExecutor
R=[r[0] for r in json.load(open("../stick/radars.json"))]
def n(a):
    r,p,h=a
    for _ in range(4):
        try:
            x=urllib.request.urlopen(f"https://unidata-nexrad-level3.s3.amazonaws.com/?list-type=2&prefix={r[1:]}_{p}_{h}",timeout=30).read().decode(); s=[int(v) for v in re.findall(r"<Size>(\d+)<",x)]; return len(s),sum(s)
        except Exception: pass
    return 0,0
for h in("2025_05_16_23","2025_05_17_00","2025_03_15_20","2025_04_02_23","2026_01_25_12","2026_12_23_12","2026_12_24_01","2025_10_05_10"):
    o=[]
    with ThreadPoolExecutor(8) as ex:
        for p in("N0B","N1B","N0C","N0H","N1C","N1H"): x=list(ex.map(n,[(r,p,h) for r in R])); o.append(f"{p} {sum(a for a,b in x)/60:.1f}/min {sum(b for a,b in x)/1e6:.0f} MB")
    print(h,"|",", ".join(o),flush=True)
