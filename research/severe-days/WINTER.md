# September 2026 to February 2027: the rules of the second closed count

Written on December 29, 2026, 09:48 UTC. No run, no outlook of the Storm Prediction Center (SPC) and no report of these months had been loaded or counted for this study. What everybody can read in the news about storms since September can't be unknown; nothing here was chosen by it.
What isn't said here goes as in `TODAY.md` and `RULES.md`.

**What is counted:** the version of `today-frozen.json` as it is, with `today_final.py`'s way of counting. Nothing is fitted, chosen or repaired between today and the count. The 00 UTC run of every day, the control and the first four members, days 2 to 7.

**Two seasons, each by itself.** One number for six months could pass on the fall alone and hide a winter that doesn't help.

| | Forecast days | Runs |
|---|---|---|
| Fall | September 1 to November 30, 2026 | August 31 to November 24 (86) |
| Winter | December 1, 2026, to February 28, 2027 | November 30 to February 22 (85) |

**A season passes** when both hold for days 3, 4 and 5 together: the skill against the climate is above 0 with its whole 95 % range (blocks of 8 days), and "15 % or more" comes true between 0.8 and 1.25 times as often as said.
**A day ahead** is opened in a season only if the season passes and the day passes both marks by itself.
**Too few days:** if "15 % or more" is said on fewer than 20 days (for a season: by fewer than 20 of its runs on any of days 3 to 5; for a day ahead: by fewer than 20 runs on that one), the answer is "not shown", and it isn't opened.
**A pass opens** the months of its own season, nothing else. The highest steps (change 16), day 2 when SPC draws nothing (17) and a day clearly worse than SPC (15) stay in force. No significant storms.
**A season that doesn't pass, or isn't shown, stays closed.** "Not shown" isn't "it doesn't work", and is told that way. To ask again takes days that don't exist yet and rules written before they begin. The two seasons are never put together afterwards to save one.

**Truth:** NOAA's Storm Events, once it has February 2027, at the earliest in June 2027. The newest file of that day, kept with its checksum.
**Are the reports complete?** Counted by month as in `months.py`, before any run is scored. A winter month can really be that quiet. So if a month has less than half of the lowest of the five years before, its reports are held against SPC's own list of that month: with fewer than 70 of 100 of those it stops, and the reader is told. Otherwise it goes on.

**Missing runs** as before: more than 2 of 100 of a season, load again; holes in NOAA's archive up to 5 of 100, named in a list that is pushed before the count.
**If NOAA changes the ensemble** (version 13) before the end of February, a season ends with the last run of the old one. It is counted if it has at least 60 runs then. If not, it is put off to the next year, and needs the frozen version to have been counted for the new ensemble first.

**Once.** All runs are loaded again from NOAA's archive with the counted program, also those the shadow run has seen. The program refuses without these rules and the frozen file pushed, and refuses a second time. It is rehearsed on September 2024 to February 2025, which belong to the years the repair was fitted on.

## Until then

- **Nobody holds a chance for a day of these months against what came:** no page, no count, no session, no text or video about a single storm. That goes by the **forecast day**, not by the run: a run of February 26 has days in March.
- **The exception to "every outlook is counted in public from its first day"** (`RULES.md`, "Does it hold for today's ensemble?", 4): forecast days from September to February are kept, but counted only after this count. The public count from March 1, 2027, takes forecast days from March 1 on.
- **The shadow run** starts on February 1, 2027, at the earliest, and keeps nothing for forecast days before that. For forecast days in February only a checksum, whether the run was complete and whether both ways of working it out agreed go on the public branch, not the chances.
- **While it is built,** it is tried on runs of March to August 2026. If it has to be a run of these months, it prints only whether it was complete and whether both ways agree: no map, no chance.
- At the top of its branch stands: "Kept for a closed count. Please don't compare with reports before it's done."
