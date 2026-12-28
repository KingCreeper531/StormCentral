# Second look: river-crest

Verdict: NOT YET

## The first report's points

- **half cured**: 1 (must): the sentence and its range weren't written; a line about the crest can mislead somebody at a river
  Cured: LAST-RULES.md now rules out any line about the crest on a warning's page, fixes the exact words of a look back with flood stage first, uses only the tested band, and sets the limit at 3 hours. count.py bank() prints the middle, the lowest tenth, the share within 1 hour and the share before the heaviest rain, by size and for picked gauges. Not cured: the new words count from the middle of the heaviest three hours but say 'after the heaviest rain', and they claim more than is measured in three other places (findings 2 and 3).
- **cured**: 2 (must): question 3 can turn to 'yes' through fast rivers
  count.py judge() gives YES only if own > 3.5 h alone also reaches 0.75, and the look back is limited to those gauges. chance() gave exactly the same as numbers() with three hours of rain put at every place of 300 made-up windows (difference 0). On made-up floods with fast gauges right 95 and slow ones 71 in 100 times, the old rule said 'yes' in about 4 of 10 cases, the new one in fewer than 1 of 10. With slow gauges truly right 82 in 100 times it says 'yes' nearly always, so the rule can still pass.
- **cured**: 3 (should): 33 in 100 isn't the chance level of picked gauges and small rivers; the 55 is printed by no script
  'Up to a third' is gone. The chance per flood is printed for all gauges, by size and for the picked gauges, and open.txt has the same figures as the text (32.5, 37.9, 43.3, 35.5; 40, 39, 31, 33, 28, 30). The 55.3 now comes from compare() and is in open.txt.
- **half cured**: 4 (should): a few gauges can carry question 3; side results have no consequence
  The four extra tests are in judge() and turn a 'yes' into 'undecided'. closed.py leaves out and names gauges above flood stage in more than 5% of the hours. But the list for the look back doesn't know about the gauges left out: they stay on it because of their open years (finding 1).
- **cured**: 5 (should): the fastest floods are thrown out as slips and nobody counts them
  crests() notes every crest thrown out and why; closed.py prints them by size, on the open and the closed years. On 400 made-up records the crests before and after the change are the same (2,894). The first reader's made-up creek is now noted as a slip. The 170 floods kept up to 50 km² match gauges.csv. The remark that the fastest floods may be missing is only promised in the text; no output prints it (finding 6).
- **cured**: 6 (small): the wider range counts, not the worse one; close calls hang on the draw
  both() takes the lower of the two lower ends and the higher of the two upper ends, with 20,000 draws. It's written into the list of how the count is made.
- **cured**: 7 (small): floods without rain aren't shown for the picked gauges
  judge() prints 'under 10 mm' and 'rain unknown' apart, for all and for the picked gauges, and question 3 once more with floods under 10 mm counted as wrong. The page's words say 'floods after rain'.
- **cured**: 8 (small): three statements and one missing check
  (a) The text now says each whole file was in memory for a moment, which fits levels.py. (b) 'All six land figures' is right. (c) The floor of 0.5 h is explained. (d) fetch.py same_files() runs before the first block. Tried with a made-up server, it goes on with equal files and stops at another factor, missing value, block size, number type or number of hours. The real descriptions of 2018, 2020 and 2021 are alike apart from the leap year's hours.
- **cured**: Named by the author: the last three hours of one gauge's file were seen on the first day
  It doesn't matter, and naming it is enough. closed.py needs 72 hours after a crest, so the last three hours of 2024 can't be one. They can only be the tail of the 72 hours after a crest in three possible hours at one gauge, and 3 of its 26,304 hours in the 5% share. No rain was beside them, and PLAN.md has named it since 2026-12-25.

## New

### 1. (must) A gauge thrown out of the closed years still lands on the list for the look back

count.py lines() joins the open years' floods with the closed ones and asks only for 5 floods and at least 3 hours to flood stage. A gauge that closed.py left out (more than 5% of the hours above flood stage) or that has no levels in 2022 to 2024 simply has no closed rows, so its open floods are enough. I tried it: count.py closed on made-up crests, with gauge 01048000 missing from the closed file. It was listed among the 57 allowed gauges. LAST-RULES.md says such a gauge is left out, but also that none is taken out by hand. So after the opening the author would have to break one rule or the other. The page would say 'since 2018' although 2022 to 2024 were thrown away.

**What to change:** Before opening: lines() takes only gauges with usable levels in 2022 to 2024. closed.py writes down the gauges left out and those without levels, and count.py reads that list and prints who falls out because of it. Add one sentence about it to LAST-RULES.md.

### 2. (must) The page's words start the clock 1.5 hours too early, in the unsafe direction

The hours are counted from the MIDDLE of the heaviest three hours (crest.py numbers(), and to_flood in lags.py). The fixed words say 'after the heaviest rain'. Tried: heaviest rain over at hour 495, crest at 500, so 5 hours after it ended; the number says 6.5. The smallest allowed value to flood stage is 3.5, which the page rounds to '3 hours after the heaviest rain'. Really the water was at flood stage 2 hours after those three hours ended. The first reader had already pointed at this gap. The words are fixed as 'exact', so it has to be settled before the opening.

**What to change:** Count A, B and C from the end of the heaviest three hours (1.5 less) and write 'after the heaviest three hours of rain had ended'. Decide now whether the limit of 3 hours is meant from there too; I'd say yes. The three questions stay as they are.

### 3. (should) The page's words say more than is measured in three more places

(a) 'after rain here': the rain is the average over all the land above the gauge, up to 2,000 km², not at the reader's place. (b) 'since 2018': the count ends with 2024. (c) 'highest mostly B to C hours': nothing checks this at the gauge itself. In my made-up run gauge 01091500, where no flood at all lay in its band, was on the list. With real flood counts and the rehearsal's rate of 71 in 100, I estimate half or fewer of the floods in the band at 1 or 2 of about 68 gauges, and fewer than 3 of 4 at about one gauge in four.

**What to change:** Write 'rain over the land upstream of this gauge' and 'from 2018 to 2024'. Instead of 'mostly', give the count: 'In X of these N floods it was highest B to C hours after ...'. Have count.py print N, A, B, C and X for each gauge, so nothing is worked out by hand afterwards.

### 4. (should) The rule that the text gives way to a weather service forecast was lost in the cure

PLAN.md says a line 'gives way to a forecast of the weather service', and the earlier LAST-RULES.md said it too. It's missing from the new version, both in the words and in the conditions. The look back is meant for the gauge's own page. If a forecast crest stands there too, somebody could read two different times.

**What to change:** Put it back as a condition: if the weather service has a forecast for the gauge, or the gauge is at or near flood stage, the look back doesn't show, or it stands clearly below the forecast. Decide which one now.

### 5. (should) 'PLAN.md stands as it is' and 'What's new only makes a "yes" harder' aren't quite true

PLAN.md says of the choice of gauges that 'the closed years have no say in it'; now a gauge falls out because of its closed hours, and that can also raise the share. PLAN.md allows a line on the warning's page after question 3; now it's ruled out. PLAN.md says 2,000 draws and the wider range; now it's 20,000 and the worse ends, which also makes a 'no' harder. All three changes are sensible and fixed beforehand; they're just not named as changes. Because closed.py skips a left-out gauge before its crests are taken, the effect can't be shown later without opening again.

**What to change:** Name the three as changes to PLAN.md and drop 'only'. Let closed.py keep the crests of the left-out gauges with a mark, and let count.py print question 3 once more with them, only to look at.

### 6. (small) One wrong figure, and figures without a kept output

LAST-RULES.md gives question 2 in the rehearsal as '+20 to +38'. By its own new rule it's +19 to +38 (rehearsal.txt: lower ends 19.2 and 19.3). The 10 slips and the 72 crests lost to gaps come from 'closed.py test', but its output isn't in the folder. Nor is any output of the trial with 2020 and 2021 and the shifted gauge. For the opening, only count.py's output is said to go into the repository, not closed.py's with the gauges left out. Nothing prints the promised remark for rivers up to 50 km², and the page's words don't have it either, although 6 of the 127 possible gauges are that small.

**What to change:** Correct the figure and put both outputs into the folder. Say that closed.py's output goes in too. Have count.py print the remark in the 'up to 50' rows, and leave gauges up to 50 km² out of the look back.

### 7. (small) The conditions of the look back leave a little room

'Size classes in which such gauges had at least 20 floods' can mean the gauges that qualify (then the limit of 3 hours for the lowest tenth can never fail, because all of them have at least 3) or all picked gauges above 3.5 h. The code does the second, which is the sensible one. How B and C are rounded isn't said. At 12 of the 127 possible gauges B is under 3 while A must be at least 3, so the page would say the water was highest before it reached flood stage. A flood already at flood stage in the hour its rise begins falls out of N and A; that's rare (17 of 2,232).

**What to change:** Write 'picked gauges with a number above 3.5 h' in place of 'such gauges'. Fix the rounding (A and B down, C up). Say what happens when B is below A, for example that the gauge gets no look back.

### 8. (small) The check of the rain files also stops at harmless differences, and only after the levels are open

same_files() compares every field, even the contact address: with only another address it stopped in my trial. It runs after closed.py, so a fixed script might have to be changed when the levels of 2022 to 2024 are already known.

**What to change:** Say now which fields count (size, blocks, number type, factor, missing value, unit) and that any other difference is only printed.

### 9. (small) Three of the four extra tests still include the fast rivers

'Every gauge weighing the same', 'without the gauge with most floods' and 'without the biggest block' run over all picked gauges, but the look back is only for those above 3.5 h. In my made-up trials with a true rate of 75 to 78 in 100, about 1 case in 10 was a 'yes' although the slow gauges, each weighing the same, were under 75. The decision from above can be read either way.

**What to change:** Ask the session that decided which one was meant and write it down. At the least, print the same tests for the gauges above 3.5 h alone.

## Checked

In short: the counting of the three questions is in order; I found no fault in it. What's missing is only about the look back, its list and its words, and it can be cured without opening anything. If findings 1 and 2 are cured as described, a look at that change is enough; no third full reading is needed.

Read in full: the report, PLAN.md, LAST-RULES.md, KNOWN.md, open.txt, rehearsal.txt, count.py, closed.py, crest.py, events.py, fetch.py, lags.py, levels.py, rain.py, made_up.py and clock_check.py at cd49a0c4, and the difference from 6af5960f. numbers.csv, PLAN.md and lags.py are unchanged since then.

Run in my own worktree, on made-up data only:
- made_up.py gives the expected picture: rivers of one size alike bring no advantage.
- The crest calculation before and after the change is the same.
- chance() against the real calculation: no difference.
- same_files() alone, with a made-up server.
- The counting of slips and gaps.
- count.py closed on made-up crests for the real list of gauges, with two planted cases.
- How often question 3 can say 'yes' at several true rates.

From numbers.csv and gauges.csv: 642 gauges, 182 picked, 127 of them above 3.5 h, and 170 floods up to 50 km². The figures in LAST-RULES.md match open.txt and rehearsal.txt, except the one named.

From NOAA's rain I read only the file descriptions of 2018, 2020 and 2021. Nothing of 2022 to 2024 was opened, not even a description.

I made no commits and no pushes. My worktree and Python environment are removed. Setting up the worktree had added one switch to the shared git settings (extensions.worktreeConfig); I took it out again.

## Not checked

- closed.py open-them, fetch.py closed and lags.py closed were only read, not run, as asked.
- The open years' real levels and rain aren't in the repository. So I couldn't recalculate open.txt and rehearsal.txt, nor the 10 slips and 72 gaps, nor the author's trial with 2020 and 2021 and the shifted gauge.
- How often half or fewer of a gauge's floods lie in its band, and how often a 'yes' comes, are estimates with made-up floods and assumed rates.
- Whether the rain files of 2022 to 2024 have the same description as 2021 is unknown until fetch.py checks it. It doesn't compare the time axis, only the number of hours.
- That the levels are in UTC and the rain's hour is the one that ends then is still taken from the author.
- Not looked for again: whether somebody has already published this.
