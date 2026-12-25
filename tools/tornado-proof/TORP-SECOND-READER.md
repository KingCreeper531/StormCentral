# What the second reader found

- **No publishable sentence is fixed beforehand, and the brief calls the 420-day count both "decides" and "a preview".**
  - Why: "Ours is better" would say more than was shown. Idea 6 also reads NOAA's ProbSevere (ProbTor included), the radars' storm lists and a second tilt (both-places/README.md). The rebuild reads one scan of one radar. So a win doesn't show that our AI reads radar better, and part of it is NOAA's own product.
  - Cure: The exact sentences for after the 420 days and after the block are now in the brief. They name our extra inputs and say that NOAA's own TORP wasn't tested. "Better than our rebuild" is allowed only after the block.
- **"420 days that chose nothing" isn't true for our side.**
  - Why: LEDGER.md: idea 6 was preferred to net-line on 2026-12-25 after both had been counted on these days (367 to 343 right marks). Level 0.25 was set on them too. Its second step learned in folds from days of 2023 to 2025, most of them among the 420. The rebuild learns only up to 2022-12-28.
  - Cure: Say so, and treat the count as a preview. "Ours is better" must also hold when idea 6's second step learns from the 140 choosing days alone. For net-line the keeper's count hardly changed that way (290 to 286 on the 280 days). For idea 6 I found no such count.
- **Counting with gain.py as it stands would push the rebuild's marks to the wrong place.**
  - Why: With `--listed`, gain.py moves both files 5 km back and 3.7 km right. Idea 6's shared table needs that, but the rebuild's marks already stand at the rotation. For net-line, standing in the wrong place meant 159 instead of 178 right marks on the 140 days. gain.py also prints 99.5, 99 and 90% ranges, but not the 95% the rule needs.
  - Cure: Move only our marks with `at_tornado`, run without `--listed`, and get 382 of 1,230 again before the rebuild is counted. Add the 95% range.
- **"Tracking as in the paper" would also give the rebuild's marks a bad motion.**
  - Why: The judge moves a mark along for 30 minutes. TORP-PAPER.md notes a cap of 15.5 m/s in the paper's tracking. A storm at 27 m/s would leave such a mark about 20 km behind after 30 minutes, and only 10 km counts as right. The brief also gives a new object no motion at all, where the paper uses a model wind. That would be a straw man.
  - Cure: The paper's tracking only links objects. For the mark, try the object's own track without the cap and the nearest listed storm's known motion on the 140 days. A new object never stands still.
- **The pass mark for "faithful" only tests the 50% level and the AUC.**
  - Why: At about 3 marks a day only the highest chances make marks (TORP-PAPER.md, section 7). A rebuild could pass at 50% and still be weak where the contest is decided. CSI and the false share also depend on how many objects are tornadic, and that share isn't held fixed.
  - Cure: Add a condition at 80%: found 22 or more, right 70 or more (paper about 28 and 76, read from a chart). Weight the test to 7.4 of 100 tornadic. If learning from half the days still beats a quarter, read the rest.
- **Reading only storms of rank 5 or more, checked on 15 days drawn by lot, can't show whether the rebuild is handicapped.**
  - Why: I drew such lots from the 140 choosing days with idea 6's own marks at 2.93 a day. Fifteen days hold 15 right marks in the middle (1 to 67 in 90 of 100 lots), so "5 of 100 more" is less than one mark. Ours starts at rank 3. The brief also doesn't say when a storm must be on the list, so scans could be picked because of a later list.
  - Cure: Read from rank 3 on, like ours, using only the scan's own list or those of the 15 minutes before. If that takes too long, compare rank 3 and 5 on all 140 days.
- **The total mixes "now" and "ahead", and the split has no consequence.**
  - Why: Of our 382 right marks 190 came before the tornado; 132 stood while it was on the ground and 60 just after (ONE-PAGE.md). A win could lie wholly in one half while the rebuild leads in the other.
  - Cure: Give both parts a 95% range and both sides' numbers in the published sentence. If one part points the other way, the sentence says so. Never write "warns earlier".
- **Right marks can count one tornado several times.**
  - Why: Marks more than 10 km apart, or one after another, can all be right about the same tornado. A side that puts many marks along a line of storms gains right marks without finding more tornadoes. Equal totals of marks don't show that.
  - Cure: Always show tornadoes found with a 95% range (ours: 396 of 1,471), and name it in the sentence if it points the other way.
- **The yardstick is the one our side was taught on, at one distance, one time window and one number of marks.**
  - Why: Idea 6 learned towards exactly this "right" (10 km, 5 minutes before to 30 after), and its usual place was measured against the same truth. The second form softens this but doesn't remove it. The 1,230 marks come from our own level.
  - Cure: Count the same marks also at 5 km and at 15 minutes instead of 30, and both sides at 2.7 and 5 marks a day. These decide nothing, but a turned sign must be told.
- **The clocks aren't the same for both sides.**
  - Why: Our marks count a storm list 7.5 minutes after its listed minute. The keeper found 13.8 of 100 later than that, and the recount with real delays is still open. For the rebuild, the weather service's unfolded velocity is a separate file with its own upload time, which the brief doesn't mention.
  - Cure: "Ours is better" must also hold with the real list delays. The velocity file isn't used before its upload; until then our own unfolding stands.
- **"Idea 6 doesn't change" isn't settled, and no order of freezing is given.**
  - Why: LEDGER.md: what goes to the exam is "idea 6, or idea 6 with what passed", and the join is still open. The other path had read 21 of the 140 reserve days, and 18 of them helped choose its recipe. So the 420 days wouldn't be clean for a joined version. The condition about the reserve, though, is already met: TORP.md names all 420 days.
  - Cure: The keeper freezes ours, then the rebuild, then counts, and neither changes afterwards. If the join changes idea 6, the keeper names the count days anew.
- **The number of marks for choosing the form isn't named, and nothing says where the paper's open points are settled.**
  - Why: At level 0.25 ours makes about 5.6 marks a day on the busy 140 days, against 2.93 on the 420, so "the stronger" could depend on the number picked afterwards. Trying settings on 2017 and 2018 would use up the proof of faithfulness.
  - Cure: Choose at 2.93 marks a day. Settle the open points in folds by year within 2011 to 2016, and keep 2017 and 2018 for the proof.
- **The hours are worked out for the wrong unit, and exam and block are missing from the plan.**
  - Why: The 340 a day in TORP.md are volumes, but the brief calls them scans and also wants every extra low scan. Our readers' speed was measured on the first two tilts only (radar.py fetches just the start of a file), while the extra scans stand later in it. The exam has 55 days and the block 170.
  - Cure: Measure two days with all low scans at rank 3 and 5, then plan everything again from that, with exam and block. The 60-hour stop stays.
- **The reading list leaves out what the keeper pushed at 03:08 and 03:10 UTC.**
  - Why: TORP-PAPER.md holds the 62 inputs, the gradient windows, the trees and the open points. `torp-days/` holds the checked day lists. Building lists by hand risks touching closed days. I checked them: no compare, builders' closed or off-limits day is in any of the three, and the count list is exactly the 280 plus the 140.
  - Cure: Name both in the brief, with the truth file. Also carry over TORP.md's rule that whoever rebuilds works on no candidate.
- **Contest B has no days, no level and no common unit, and mislabels the .17.**
  - Why: "Each storm in each scan" means different things for ours and for the rebuild. The .17 belongs to tornado plumes made from TORP with extra quality control, counted within 10+ km and 30 minutes. It isn't a score of TORP's own objects.
  - Cure: Use the 140 days, with the rebuild's objects as the unit and each side at its best level. The .17 is taken out.
- **The note on enough days doesn't say what happens in a close race.**
  - Why: From the keeper's table I work out that the 420 days show our lead about 85 to 90 times in 100 if the rebuild has 87 of 100 of our right marks, so that claim holds. At 93 to 96 it is only about half the time. I tested the stand-ins on the 140 days against net-line, our first step alone and ProbTor: the ranges are about as wide, so the simulation isn't the weak point.
  - Cure: Put both figures in the brief, so that "no difference shown" isn't read as "equal".

# The corrected brief

# Our tornado AI against a rebuild of TORP's recipe

TORP's trained model isn't public. Always write "a rebuild of TORP's published recipe".

**Read first** (`git show origin/<branch>:<path>`)
- `tornado-look-test`, `tools/tornado-proof/`: TORP.md, TORP-PAPER.md, RULES.md, GAIN.md, LEDGER.md, `torp-days/`
- `tornado-ai-2`: `tools/tornado-ai/both-places/README.md` (ours: idea 6, level 0.25)
- Paper: repository.library.noaa.gov/view/noaa/48189

New branch: `tornado-torp`. Push every rule before its result. Whoever rebuilds works on no candidate and opens no rows of idea 6. The keeper counts.

## Days
| For | Days |
|---|---|
| Learning the published form; the paper's open points settled here, in folds by year | 2011 to 2016 |
| Proving it faithful | 2017, 2018 |
| Learning the second form | `torp-days/learn.txt` (669) |
| Choosing | `choose.txt` (140) |
| Open count, once | `count.txt` (420) |

Truth: as in the paper for the published form, otherwise `tools/tornado-look/truth.py`.

**Stay closed:** 2026, `off-limits.json`, the builders' `closed-days.txt`, the compare days.

**The 420 days aren't untouched.** Idea 6 was preferred to net-line after a count on them (367 right marks to 343), and its level was set on them. It learned from days of 2023 to 2025, the rebuild only up to 2022. So this count is a preview; the block decides.

**Order:** the keeper freezes ours, then the rebuild, then counts. Neither changes afterwards. If the join changes idea 6, the keeper names the count days anew. The rebuild goes into RULES.md and the judge before the exam, or stays out. One exam, one block, both opponents.

## Contest A: right marks
At 1,230 marks each on the 420 days (2.93 a day), who has more right ones? Right: a tornado within 10 km of the moving mark, from 5 minutes before to 30 after it begins. Idea 6 has 382.

95% range, 10,000 draws of blocks of 5 days:
- **Ours is better:** range above zero, middle value above zero without the three biggest days. Both must also hold with idea 6's second step learned from the 140 choosing days alone (folds, 3 days clear), and with the storm lists' real delays.
- **The rebuild is better:** range and that middle value below zero.
- **Otherwise:** "no difference shown", with the range. Never "equal".

**Counting:** `gain.py` needs a 95% range added. Its `--listed` would move both sides' marks by 6 km: move only ours with `at_tornado`, run without it, and get 382 of 1,230 again.

**Beside it, with 95% ranges:**
- *Ahead* (tornado still to come) and *now* (on the ground or just over). Ours: 190 and 192.
- Tornadoes found: several marks along a line can be right about one. Ours: 396 of 1,471.
- The same marks at 5 km, and at 15 minutes instead of 30; 2.7 and 5 marks a day.

The sentence names whichever points the other way.

**Enough days?** If the rebuild has 87 of 100 of our right marks, the 420 days show our lead about 85 to 90 times in 100, one block 56; at 93 to 96 the 420 days about 50. Above 75, the parent session decides before any block.

### The only sentences allowed
- *After the 420 days:* "On 420 days open to us, at 1,230 marks each, our system had X right marks, a rebuild of TORP's published recipe Y (95% range of the difference A to B). N of our X came before the tornado, M of its Y. Ours also reads NOAA's ProbSevere, storm lists and a second tilt; the recipe reads one scan of one radar. NOAA's own TORP wasn't tested."
- *After the block:* the same with "170 secret days" and its number of marks. Only then "better than our rebuild".
- Never "beats NOAA" or "warns earlier".

### Fair to the recipe
- Every object in each scan. Marks stand at the rotation.
- **A mark's motion:** the paper's tracking (9 km, last four places, at most 15.5 m/s) only links objects. Try its own track without that cap, and the nearest listed storm's known motion. A new object never stands still.
- Extra low scans count, ready 45 seconds after the last ray; the weather service's unfolded velocity not before its upload.
- Two forms: as published, and taught on our judge's question. The one with more right marks at 2.93 a day on the 140 days competes; both are shown. Twelve versions at most.
- **Scans:** nearest radar within 160 km of listed storms from rotation rank 3 on or a TVS, if the scan's own list or one of the 15 minutes before has it, never because of a later list. If that takes too long, compare rank 3 and 5 on all 140 days; if 3 has more right marks, ask the keeper.

### Steps (4 cores)
TORP.md's 340 a day are *volumes* at rank 5; our readers' 10,000 an hour were first tilts.

1. **Measure two days** (2023-03-31, 2023-07-08) at rank 3 and 5, all low scans: volumes, time, memory, disk. Plan from that, with exam (55 days) and block (170). *Stop* over 60 hours: ask for a second machine.
2. **Reader.** Until mid-2016 files are gzip with plain messages. Use the weather service's unfolded velocity where it exists (from 2020 on). *Stop* if our own unfolding has over 3 of 100 gates near rotation wrong on 2021 and 2022 scans.
3. **Learn** from half the days, by lot. If half beats a quarter by .005 AUC, read the rest.
4. **Faithful?** Below; *stop* if not.
5. **Second form:** 40,000 scans, all near tornadoes, a weighted draw of the rest. Then **choose.**
6. **Freeze** with hashes and three free days. The keeper checks for leaks and weaknesses. *Stop* until passed.
7. **Score** the 420 days without seeing outcomes. Report missing scans before the count.

### Pass mark for "faithful"
2017 and 2018, mixed as in the paper without its hand-picked storms, weighted to 7.4 of 100 tornadic; reports without an object are missed. **All must hold:**
- At 50%: CSI .33 or more, found 50 to 63, false 42 to 55 (paper .36, 57, 50).
- **At 80%, nearer to where marks begin:** found 22 or more, right 70 or more (paper about 28 and 76).
- AUC .87 or more; AzShear maximum the most important input.

CSI above .42: look for a leak. One repair, then no contest under TORP's name.

## Contest B: counted the paper's way (decides nothing)
On the 140 days, each object of the rebuild in each scan; ours answers with its highest chance within 10 km, otherwise 0. Yes: a tornado within 20 km and 5 minutes. Each at its best level, weighted to 6.9 of 100. Over .36 is no win: the paper picked its scans around reports.

## Contest C: the real one
Draft only; the owner decides. Ask NSSL for TORP's output on the open days and all of 2026 (never name a block's days; it stays unopened), or the forest file, fill-in values and input order; its version, learning days, permission to publish. Only this can lead to "better than TORP".

## If the recipe wins
Say so as plainly. What it adds goes to our next version, with its own count.