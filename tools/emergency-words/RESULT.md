# Which warnings really are an emergency, and does the app call them one?

2026-12-25 08:46 UTC. The rule for the truth is in `RULE.md`, pushed (e3b34376) before the app's code was looked at.

## The texts
Iowa State University's archive, 1 January 2007 to 25 December 2026: every TOR, SVS, FFW and FFS with "emergency" in capitals or small letters, asked for one at a time with pauses. 27,270 products; 19,830 segments of tornado and flash flood warnings (updates of thunderstorm warnings alone left out). The archive's search takes four letters ("MERG", "merg"), so a word misspelled within them isn't found. All 936 segments with the tag CATASTROPHIC (since 2012) have the words too. Spanish translations from San Juan (37) have no warning number and are left out. A second set, 2001 to 2006, was fetched to test the finished rule. Before 2007 warnings mostly have no number.

## The truth
Read by eye: all 576 segments with any unusual wording, 300 drawn from the 1,808 plain ones (all 300 right), and every distinct wording of the word. **2,169 updates in force, in 1,144 warnings, were an emergency** (7 of them doubtful, counted as real); 10 said that one was over, the others only mention the word.

## What the app did (main of 58b053d0), headline and tags in their own fields, as api.weather.gov sends them
| | missed of 2,169 | warnings never called one, of 1,144 | named that weren't |
|---|---|---|---|
| page, web push, Android in the background | 386 (18 of 100) | 146 | 21 |
| Android's night alarm | 282 (13 of 100) | 117 | 0 |

With the headline as part of the text: page 28, night alarm 256. **How the interface filled its fields years ago can't be checked,** it keeps only days; the truth for the page lies between 28 and 386. By year and office: `by-year.txt`. Every missed one quoted: `missed.md`.

**Since 2020** the page missed 3 updates, the night alarm 15 (11 warnings): Tulsa 2022, New York 2023, Houston, Burlington and Greenville-Spartanburg 2024, San Antonio on July 4, 2025 (two warnings with "A Flash Flood Emergency remains in effect for areas along the Guadalupe River", for Kerrville, Comfort and Center Point), Blacksburg 2020. Most have the tag CONSIDERABLE. Why:
- the night alarm asked for "this is a ..." or "... emergency for", and not "continues", "remains in effect", "is embedded", "a flash flood emergency for";
- the page and the push didn't read the headline;
- "flood emergency" and "flash flood warning emergency" were unknown.

**A wrong belief in the tests:** "remains in place for Mitchell and Avery Counties" and "for Jackson County" were kept as examples of another county's emergency. The warnings with these sentences (0091 and 0083 of September 27, 2024) were for just those counties. Among the 2,179 updates in force that name an emergency as on or over, none speaks of one elsewhere only; those all come in cancelling messages.

## The new rule (branch emergency-words, one commit)
Any mention in the text or the headline counts, but for: "will / may be issued", "need a", "followed by a", "upgrade to a", "potential for a", "replaces the", "no longer in the", and "... cancelled / no longer in effect / has ended" of the same sentence without another warning in between. In flash flood warnings also "this is an emergency", "emergency flooding conditions" and "public emergency".

| | missed | named that weren't |
|---|---|---|
| 2007 to 2026, all four ways | **5** of 2,169 | 3 (night alarm 2) |
| half it was made on / other half | 5 of 1,061 / 1 of 1,108 | 1 / 2 |
| 2001 to 2006, texts not seen before | **1** of 89 (the old rules: page 77, night alarm 52) | not counted: only drills |

- The 5: Jackson KY and Birmingham, 2009, had the words only in the product's title ("FLASH FLOOD WARNING...FLASH FLOOD EMERGENCY"), which the interface doesn't pass on.
- The 1 in the other half was "THIS IS A TORNAGO EMERGENCY" (Huntsville, April 27, 2011). That spelling was then allowed, so the table's first line has it. The other half wasn't blind: I had read the odd wordings of both.
- The 1 of 2001 to 2006: "THIS IS A VERY SERIOUS EMERGENCY", in a tornado warning, which rings anyway.
- The 3 named: Paducah 2023 ("will replace the ..."), Des Moines 2018 ("replaces the prior ..."), Houston 2019 (a tornado warning where a flood emergency was on, which is even true).
- Drills have the words as well; the app only asks for real messages. Cancelling ones are sorted out by their kind, as before.
- TypeScript and Java say the same for all 19,830. 7,553 tests of the page and 54 of Android pass (the latter with plain Java, not with Gradle or on a phone).

**Not tested:** a real phone; emergencies in other products (flood warnings, tropical statements, civil emergency messages); texts in Spanish; how the interface splits old texts.

## Does an emergency come with the warning or as an update? (added 2026-12-25 08:54 UTC, `upd.py`)
Of 1,130 warnings that were an emergency at some time and whose start is known, 459 (41 of 100) became one by an update of the same number: tornado 170 of 276, flash flood 289 of 854. Since 2020: 44 of 86 and 117 of 350. Minutes after the warning's start, middle (25 to 75 of 100): tornado 14 (8 to 23), flash flood 96 (51 to 173). An office often declares one with a new warning and number for an area that was warned already; those count as "with the warning", so the share of people who had been told before is higher.
