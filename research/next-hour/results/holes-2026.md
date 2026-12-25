# A new hole in the newest scan

When a radar goes off, its storms look to the network as if they had ended, and that reaches further than the hole. So `country.py` gives no estimate around it: 130 km around any gap that isn't in all four scans, and 300 km around new gaps in the newest scan when they have more than 3000 cells together. With less than three quarters of the usual ground in all four scans it publishes nothing (radars overlap: that's about a third of them out).

Tried on 5 starts (2026-04-12 22:30, 05-18 22:00, 06-22 11:40, 07-15 19:30, 12-24 19:00 UTC) with made-up holes of 120 and 200 km radius, at up to three stormy places each: 30 runs, compared with the same scans without the hole. No ranges: too few starts.

How many of the "likely" places were no longer likely with a hole, by their distance from its edge, before anything was silent out there:

| Distance | Rain | Storms |
|---|---|---|
| 130 to 200 km | 1.3 % | 6.4 % |
| 200 to 300 km | 0.5 % | 0.9 % |
| 300 to 400 km | 0.3 % | 0.2 % |
| 400 to 600 km | 0.05 % | 0.06 % |

With the rule, of all the likely places outside the holes in the whole country: 0.02 % were called less likely (970 of 4,529,066 for rain, 150 of 643,010 for storms), 14 % and 19 % had no estimate. A hole of 120 km radius silences 3.3 % of the ground the radars see, one of 200 km up to 5.1 %.

`gaps.py` also has a made-up line of storms moving out of a hole at 100 km/h: with the rule none of the 9823 likely places (rain) and 5607 (storms) outside it is called less likely; with no silence at all it was 8251 of the 9823.
