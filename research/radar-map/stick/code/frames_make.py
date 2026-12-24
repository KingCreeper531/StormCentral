"""Picks the frames: hours were chosen from station reports only (scan_days.py), the minute and second inside the hour by a seeded draw."""
import json,random,os
C=[("tornado","Tornado night, Kentucky, birds in the air","tornado night",["2025-05-17 02","2025-05-17 03@50:00","2025-05-17 05"]),
("bigwinter","Wide winter storm with ice, Texas to New England","wide winter storm",["2026-01-25 06","2026-01-25 14","2026-01-25 21"]),
("sierra","Mountain snow, California and the Rockies","mountain snow",["2026-02-17 12","2026-02-17 16","2026-02-17 20"]),
("northwest","River of rain into Washington, Canadian border, snow in the Midwest","coast and border",["2025-12-10 03","2025-12-10 10","2025-12-10 18"]),
("rockies","Snow in the Rockies","mountain snow",["2026-12-05 12","2026-12-13 07","2026-12-13 12"]),
("noreaster","Blizzard on the East Coast","coast and border",["2026-02-23 07","2026-02-23 12"]),
("lakes","Snow showers off the Great Lakes","coast and border",["2025-11-10 08","2025-11-10 12"]),
("hurricane","Hurricane Helene comes ashore in Florida","coast and border",["2024-09-27 01","2024-09-27 03"]),
("summer","Summer thunderstorms","summer storms",["2026-06-20 22","2026-08-20 23"]),
("birds","Clear night with birds on the move","clear night, birds",["2026-10-08 04","2026-10-08 06","2026-05-12 05"]),
("quiet","Nearly dry winter day","little rain",["2026-12-02 09","2026-12-02 12"]),
("spring","Wide light rain, East","wide rain",["2026-04-05 15"]),
("today","Rain East, snow Midwest, Dec 23","wide winter storm",["2026-12-23 18"])]
X=[("x-autumn","Autumn front","wide rain",["2026-10-16 05"]),("x-may","Rain and storms at night, East","wide rain",["2026-05-07 05"]),
("x-jan","Snow in the Midwest, rain in the South","wide winter storm",["2026-01-10 12"]),("x-dec16","Snow and rain, East","wide winter storm",["2026-12-16 12"]),
("x-lakes","Snow off the lakes, rain on the West Coast","coast and border",["2026-12-19 12"]),("x-lakes2","Snow showers, Northeast","coast and border",["2026-02-12 08"]),
("x-west1","Rain and mountain snow in the West, ice in the East","mountain snow",["2025-12-26 20"]),("x-west2","Mountain snow","mountain snow",["2026-11-20 09"]),("x-west3","Rain in the West","mountain rain",["2026-10-13 05","2026-02-08 12"]),
("x-summer","Summer thunderstorms","summer storms",["2026-07-15 21","2026-08-05 23"]),("x-quiet","Nearly dry day","little rain",["2026-11-10 12"]),("x-spring","Spring front","wide rain",["2026-04-18 15"])]
r=random.Random(20261223); out=[]
for cid,name,kind,hs in C+X:
    for h in hs:
        m,s=r.randrange(60),r.randrange(60); d,hh=h.split("@")[0].split(); ms=h.split("@")[1] if "@" in h else f"{m:02d}:{s:02d}"
        out.append(dict(id=f"{cid}-{d[2:].replace('-','')}-{hh}",case=cid,name=name,kind=kind,set="exam" if cid[:2]=="x-" else "practice",time=f"{d}T{hh}:{ms}Z"))
json.dump(dict(note="One frame = one moment, whole country. Hours picked from station reports only; minute and second drawn (seed 20261223), except 03:50 on May 17, 2025, the minute from PLAN.md. set = practice: tune as you like. set = exam: other storms, only for the last test of a finished map.",frames=out),open(os.path.dirname(os.path.abspath(__file__))+"/../frames.json","w"),indent=1)
print(len(out)); [print(f["id"],f["time"]) for f in out]
