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
**Too few days:** a run counts here when it says "15 % or more" anywhere on at least one of days 3, 4 and 5. A season needs 20 such runs; a day ahead needs 20 runs that say it on that day. With fewer the answer is "not shown", and it isn't opened.
**A pass opens** the months of its own season, nothing else. The highest steps (change 16), day 2 when SPC draws nothing (17) and a day clearly worse than SPC (15) stay in force. No significant storms.
**A season that doesn't pass, or isn't shown, stays closed.** "Not shown" isn't "it doesn't work", and is told that way. The two seasons are never put together afterwards to save one.
**"Not clear"** is a season whose skill is above 0 but whose range reaches 0. With one winter of 85 runs that may well happen, even if the chances are good. It stays closed as well, and is told as "not clear". It may be asked **once more**, a year later: both years of that season together, with the same frozen version on the same ensemble, the same mark for "15 % or more", and a 97.5 % range instead of the 95 % one, because it is the second look. Never a third time.
Any other season that didn't pass may only be asked again with rules of its own and with days that don't exist yet, the first year not counted along.

**Truth:** NOAA's Storm Events, once it has February 2027, at the earliest in June 2027. The newest file of that day, kept with its checksum.
**Are the reports complete?** Counted by month as in `months.py`, before any run is scored. A winter month can really be that quiet. So if a month has less than half of the lowest of the five years before, its reports are held against SPC's early list: the daily reports of that month, the filtered ones without doubles, of the same kinds (tornadoes, hail from 1 inch, wind). Not SPC's final file, which is made from Storm Events and would only confirm itself. With fewer than 70 of 100 of the early ones it stops, and the reader is told. Otherwise it goes on.

**Missing runs** as before: more than 2 of 100 of a season, load again; holes in NOAA's archive up to 5 of 100, named in a list that is pushed before the count.
**If NOAA changes the ensemble** (version 13) before the end of February, a season ends with the last run of the old one. It is counted if it has at least 60 runs then. If not, it is put off to the next year, and needs the frozen version to have been counted for the new ensemble first.

**Once.** All runs are loaded again from NOAA's archive with the counted program, also those the shadow run has seen. The program refuses without these rules and the frozen file pushed, and refuses a second time. It is rehearsed on September 2024 to February 2025, which belong to the years the repair was fitted on.

*Made exact on December 29, 2026, 09:49 UTC, after the reader of the rules had read it and before anything was looked at: which list of SPC's, how the 20 runs are counted, and what "not clear" means.*

## Until then

- **Nobody holds a chance for a day of these months against what came:** no page, no count, no session, no text or video about a single storm. That goes by the **forecast day**, not by the run: a run of February 26 has days in March.
- **The exception to "every outlook is counted in public from its first day"** (`RULES.md`, "Does it hold for today's ensemble?", 4): forecast days from September to February are kept, but counted only after this count. The public count from March 1, 2027, takes forecast days from March 1 on.
- **The shadow run** starts on February 1, 2027, at the earliest, and keeps nothing for forecast days before that. For forecast days in February only a checksum, whether the run was complete and whether both ways of working it out agreed go on the public branch, not the chances.
- **28 clean days** before anything of it is shown, in a row from the first day of the job. A day is clean when its run was complete and came out the same the second time.
  A difference that isn't explained: the cause is found first, then the 28 days begin again. A day without its second time isn't clean.
  Always the last 28 days are looked at, and at least 24 of them have to be clean, whatever the reason for the others.
  A gap is allowed when NOAA's archive doesn't have the run on the next day either, that is, when it answers that a file isn't there (404). Any other reason is ours. If it's there then, the gap was ours or it came late; that is told, and at most 2 of the 28 may be like that.
  February 2027 has 28 days, and the second time of the last one is on March 1: so nothing can be shown on March 1 itself. The public count begins on that day all the same.
- **Whether NOAA has changed the ensemble:** on the first of each month, beginning in February 2027, somebody reads NOAA's service change notices for the GEFS and writes the date into the table below. The job compares the list of fields as well.
- **While it is built,** it is tried on runs of March to August 2026. If it has to be a run of these months, it prints only whether it was complete and whether both ways agree: no map, no chance.
- At the top of its branch stands: "Kept for a closed count. Please don't compare with reports before it's done."

| Notices read on | By | Anything for the GEFS? |
|---|---|---|
