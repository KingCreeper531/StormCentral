# Which lost tornadoes could a forecaster have flagged?

For a version 3, asked for by the leading session. Plan, written 2026-12-28 10:25 UTC before anything is counted. No model, no choice by result, only the 232 used days (1,743 tornadoes). Beside `WHERE-LOST.md` here and path 1's `where-lost.md`.

**Lost** means: no right mark of the join (version 2's list) before touchdown, at 2.7 marks a day. Path 1 alone is shown beside it.

**Could it have been flagged?** The first that fits:
1. **It was:** a tornado warning held at the place at touchdown and was out 5 minutes or more before. Apart: "radar indicated", nothing touched down nearby before.
2. **Something was on the screen:** no such warning, but low rotation in MRMS within 7 km of its place reached the level of 1 in 10 ordinary half hours (6.1) in two scans or more, 5 to 30 minutes before.
3. **Nothing stood out** in this rotation, or no radar was near.

**Kind,** one for each, the first that fits. The storm records' own text (written after the event) says the first two and helps with the third: this is for explaining only.
- **tropical:** hurricane, tropical storm or its remnants in the text
- **landspout, waterspout:** those words in the text
- **line:** rain of 40 dBZ in one piece, 100 km or longer and slim, within 10 km; or "QLCS", "squall line", "line of storms", "bow" in the text
- **far:** a single storm more than 100 km from the nearest radar
- **short and weak:** a single storm nearer than that, EF0 or unknown, path under 3 km
- **other single storms**

**Two radars disagree** goes across the kinds: the nearest or the second radar (within 160 km) shows a rotation speed of 18.5 m/s or more within 7 km of the storm in the 30 minutes before, the other one stays 8 m/s or more below its value. From `tornado-far/low-scans.parquet`, only on its 114 days and only where path 1 has a storm.
