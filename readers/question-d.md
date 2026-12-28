# Readers' findings: question-d

Verdict: NOT YET

## 1. (must) All seven checks vote on the difference, which is known beforehand. The number that is the result has no check at all

RULES.md says 'That it falls is no discovery. The result is how many are left.' But 'Answer' lets the seven checks decide only on 'fewer / more / can't tell', and count() in along.py prints only differences for them. The word few / some / many depends on nothing.

Made-up example on the real 3,361 tornadoes, run through the study's own count(). At the later place I put in 8 of 100 under 5 minutes where a recorded place is within 2 minutes, 35 where the place is only guessed, and 8 at the end of the path. The script says: '24.7 (some), difference -30.0 -> fewer without warning later on', and every check it ran passes. Yet it was 9.9 at the recorded places and 8.9 at the end of the path, both 'few', and 36.1 at the guessed ones, 'many'. The script doesn't print these three numbers, so nobody would notice.

**What to change:** For every check, print the share at the later place itself with its range, beside the difference. Write now: the word stands only if the share falls under the same word (or within 3 points) in each of these: recorded places only, places moved by the line's error, one warning only, all times 5 minutes earlier and later, wrong hours taken off (next point). Otherwise the page gives the number and the spread of the checks, without a word. The end of the path is shown but has no vote on the word, since it is later by nature.

## 2. (must) Tornadoes written down with a wrong hour count as 'no warning', and that check was dropped from D

NOT-COUNTED.md itself quotes 36 of 461 entries with a wrong time or place, many off by one or two hours. A tornado written an hour off usually looks unwarned at both places. That hardly changes the difference, but it raises the number that is the result. RULES.md doesn't mention it, not even under 'What it can't show'. The ready function hours() in count.py isn't used for D.

Made-up run with a true share of 8 to 9 of 100 unwarned later on, if every wrong entry then looks unwarned (the most it can do): with 3 of 100 entries an hour off, 10.5 are counted; with 5 of 100, 12.9; with 8 of 100, 16.4. So 'few' becomes 'some' through errors of the record alone.

**What to change:** Run the wrong-hour check from count.py on D's tornadoes: those unwarned at both places, moved by every 10 minutes up to 180, with the bump at 60 and 120 minutes. Show the number a second time with the most that could be wrong hours taken off, and give that a vote on the word. Add to 'What it can't show': wrong times in the record make the number too high.

## 3. (must) The sentence says 'of 100 places'. What is counted is one single point per tornado

Number 1 reads 'of 100, how many places reached after ten minutes had less than 5 minutes', and the title speaks of 'the places it reaches'. Counted is only where each tornado was at minute 10 exactly. 'Reached after ten minutes' will be read as everything from then on.

That isn't the same. In the real list, tornadoes of 30 minutes and more are 14 of 100 but make up 49 of 100 of all minutes from the tenth on. On my made-up warning shapes, under 5 minutes from the tenth minute on came out at 62.8 when every place counts alike, 57.7 when every tornado counts alike, and 58.1 at the tenth minute. For 553 of the 3,361 (1 in 6) the record says exactly 10 minutes, so 'the place it then reaches' is where it ended.

**What to change:** Write the sentence as it is measured: 'Of 100 tornadoes that lasted at least ten minutes, N had given less than 5 minutes of warning or none to the place where they were at the tenth minute.' Change the title too: 'surprise' isn't measured. Show beside it the same share over all places from the tenth minute to the end, each tornado counting once. points.pkl and count.tornado() already allow that.

## 4. (must) The fixed answer 'fewer without warning later on' can be plainly false

The difference is about 'less than 5 minutes or none', not about 'without warning'. Ten more minutes lift every late warning over the 5-minute line by themselves.

Made-up example in the study's count(): every tornado is warned 4 minutes ahead and the warning covers its whole way. Nobody is without a warning at any place. The script says: 'at the start 100.0, after 10 minutes 0.0 (few), difference -100.0 -> fewer without warning later on', and all checks pass. RULES.md admits that the ten minutes come by themselves, but the answer's words don't reflect it. The difference in 'none at all' is printed without a value or a range of its own.

**What to change:** Name the answer after the measure: 'fewer with less than 5 minutes or none'. Allow 'fewer without any warning' only if the difference in 'none at all' has its own range below zero, and print that difference with its range. Always say in the same breath how much of the fall is only the ten extra minutes (see the fake control below).

## 5. (must) The script names one word even when the range crosses a border

Rule: 'If the range crosses such a border, both words are named.' In along.py, count() prints only word(b[0]), the word for the middle value. My made-up run gave '24.7 [23.3 to 26.2] (some)', although the range reaches 'many'. With ranges of about 3 points either way, that would happen for true values of roughly 7 to 13 and 22 to 28.

**What to change:** Take the word from both ends of the range and print both if they differ. Add a test with a range over 10 and one over 25.

## 6. (should) The 'one warning only' check doesn't test the doubt about old warnings

RULES.md answers the doubt 'a new tornado under an old warning counts as warned' with 'The check with one warning only has a vote.' That check separates joined warnings. It doesn't take out a warning that was sent for another storm.

Made-up case with the study's code: an old warning, on since 35 minutes, lies over the later place, and nothing was sent for this tornado. Joined: 35 minutes. One warning only: also 35 minutes.

**What to change:** Take that sentence out, or add a check that does it. For example, count a place as warned only by warnings that also cover the tornado's place at the minute they were sent or at its start, or that were sent after it began. At the least, print how many later places are warned only by a warning sent before the tornado began that never covered its start.

## 7. (should) The check with 'a recorded place near the tenth minute' mostly looks at tornadoes that were already ending

Counted in the real list: of the 1,461 tornadoes, 1,135 (78 of 100) lasted only 10 to 12 minutes, so the recorded place is simply their end. Only 326 have a recorded place there while the tornado went on. The other 1,900 of 3,361 rest on the guess. 1,112 of those have only one piece in the record, and the line was never tried on that kind. So two of the three checks meant for the guessed place look largely at the same thing, the end.

**What to change:** Split this check in two and show both: ended within 2 minutes of the tenth (1,135), and a recorded place in between (326). Say in the rules that for 1,900 tornadoes only the run with moved places tests the guess.

## 8. (should) 'Gone if all starting times were wrong by N minutes' says 9 almost whatever happens

With made-up warnings of 45 and 25, 60 and 20, 30 and 27, and 35 and 5 of 100, the script printed 9 minutes each time, for differences from about 3 to 40 points. The reason: only the start is moved while the later place keeps its time, so the ten minutes built into the comparison are used up. With warnings that miss the start altogether it printed 'None'. A reader would take '9 minutes' as proof of strength.

**What to change:** Drop it. Instead move start and later place together by 1, 3 and 5 minutes both ways and show the number itself each time.

## 9. (should) No fake control, so nobody can tell how much of the fall is only the ten minutes

The project's general rules (research/RULES.md on question-first-storm, section 4) ask for a fake control for every idea. D has none, and doesn't say why.

**What to change:** Lay the same warnings over two more points per tornado: the start place itself ten minutes later, and the place equally far on the opposite side of the start, at the tenth minute. If they fall as much as the real later place, the fall comes from time passing and from large warnings, and the page says so. It needs only two more rows in points().

## 10. (should) The border of 10 minutes lies right on a heap of rounded times

In the real list 478 tornadoes last 9 minutes, 647 last 10, and 327 last 11. Many '10 minutes' are rounded. After taking out those that hardly moved, 553 of the 3,361 counted ones last exactly 10. Whether they are in or out is a choice that can move the number, and the rules don't mention it.

**What to change:** Write down now: the main number has 10 and more, and a check with 12 and more (or 15 and more) stands beside it and has a vote on the word.

## 11. (should) The test against December has no expected numbers in the rules, no stop in the code, and a limit wide enough for a one-minute mistake

In December's tables the share falls by about 2 points for each minute of warning asked for (by day 50.7 at 1 minute, 42.1 at 5). So a slip of one minute in the code shifts the result by about 2 points and could just pass.

'count.py old' only prints numbers. It compares nothing, and 'along.py' runs without it. The years 2012 to 2018 also lie wholly in both counts and aren't used. On the good side: without any warning, the tornado numbers already fit (day 1,326 against 1,343 and 1,498 against 1,508; night 468 against 471 and 497 against 507), so 2 points for each group is reachable.

**What to change:** Write December's shares with 5 minutes or more into the rules: before 2012, day 52.0 and 53.2, night 53.9 and 54.0; 2012 to 2018, day 35.3 and 38.9, night 35.9 and 40.6. Limits: each of the eight within 2 points, and all four groups of a period together within 1 point (53.0 before 2012, 37.9 for 2012 to 2018). Let 'old' write a file that says passed, and let along.py refuse to print without it. If it fails, every change to the code is written down before D's numbers are seen.

## 12. (should) 'Few' can sound like safety

The project's rule is: nothing that lets anybody feel safe in a warning. The page may not say 'after ten minutes you'll be warned', but 'few of the places still had less than 5 minutes' tells people the same. The study also can't speak for a tornado whose length nobody knows yet.

**What to change:** Give the number as '1 in N tornadoes that lasted this long'. Or use the word for the danger side only, and always put next to it that nobody knows beforehand how long a tornado will last.

## 13. (should) Not found answered in print, but two neighbors are missing from the list

Nine searches found no paper that gives the same tornado at its start and at its tenth minute with the never-warned ones in. That doesn't prove there is none. I opened Stumpf and Gerard 2021: 433 tornadoes, 20,070 minutes, 6% negative or zero, never-warned ones left out. RULES.md has it right.

Missing in RULES.md:
(1) Schoor 2018, 29th Conference on Severe Local Storms, 13B.4. It scores each tornado in 5-minute pieces from touchdown on, unwarned pieces included. That is close to D's idea. I saw only search summaries; its host is refused here.
(2) Brotzge and Erickson 2010, 'Tornadoes without NWS Warning', which has a figure of warned and unwarned tornadoes by path length. NOT-COUNTED.md names it only for its 26 of 100. One search summary said less than 10 of 100 paths of 20 km and more stayed unwarned, but it didn't clearly name the source and a second search didn't confirm it.

**What to change:** Add both, marked as search summary only, and say that they couldn't be opened. Keep 'we haven't found it published', and name the 2010 paper beside the number, since its long paths are the nearest published figure to compare with.

## 14. (small) Loose ends in the script

(1) 'Later only, warning on already' uses joined warnings. If an old warning ends at minute 3 and a new one is sent at minute 3, all 200 made-up cases are called 'on already'. A warning sent in the very minute the tornado began is called 'sent after it began'.
(2) The warning files are read for the tornado's year and the year before, not the year after. Two counted tornadoes began in the last two hours of a year.
(3) The seventh check, places moved by the line's error, doesn't appear in made-up.txt, and the overlay step had no rehearsal with shapes. I did one and it works.
(4) One file 'go' also opens the way for A, B and C, which were given up on purpose.
(5) No download script, and no note of which versions of the yearly tornado files were used. NOAA lists up to three per year; the newest gave the same 3,361.

**What to change:** (1) Use single warnings for 'on already' and name the case of the same minute. (2) Read the next year's file too, up to 2022. (3) Put a rehearsal with made-up shapes into the tests. (4) Let count.py without an argument refuse, or ask for a 'go' of its own. (5) Add the download script and the file names.

## Checked

I read RULES.md, NOT-COUNTED.md, along.py, count.py, tornadoes.py, sim.py, both test files and the three text results at 1de1673c3, the earlier reader's 15 points, and December's plan, code, results and tables.

**The study's own runs:** all 23 tests pass (9 and 14). With NOAA's tornado files for 2008 to 2022 only, I rebuilt the list and got exactly the author's numbers: 21,163 pieces, 18,350 tornadoes, 3,361 counted on 1,033 days, 795 places tried, off by 1.4 / 3.3 / 4.0 km.

**The overlay code is right.** I wrote 34,589 made-up warning shapes in Iowa State's file format and ran overlay, count and the December test on them in a folder of my own that held only made-up warnings. A separate minute-by-minute calculation of mine agreed at all 2,500 places compared.

**Warning files:** one real sample of warnings alone (May 10, 2010; no tornado laid under it) shows that updates join without a gap and that the rows of ended warnings have no length and drop out.

**The author's own doubts:**
- **Guessed place:** the errors are given fairly. The places it was tried on belong to tornadoes about as long (19 against 17 minutes in the middle) and faster (67 against 48 km/h) than the guessed ones with one piece, so I see no sign that it flatters. The open point is which checks really test it.
- **Same event twice:** at most 63 of the 3,361 counted look like the next piece of another tornado (within 5 km and 15 minutes, in another county), and 10 of them within 2 km. That's too few to matter.
- **Longer paths for warned ones, and nobody knowing the length beforehand:** both are said in the rules, and that's all one can do.

**Borders 10 and 25:** fixed beforehand and fine as such. Blocks of days, seed and 20,000 draws are fixed too.

**Earlier reader's 15 points:** those that still concern D are met, except that the check for wrong hours is gone and there is no fake control.

I laid no real warning over any tornado, opened nothing from 2023 on, and made no commit or push. My worktree, environment and data folder are removed.

## Not checked

- **How many times in the record are really an hour off** among tornadoes of ten minutes and more. My figures of 3, 5 and 8 of 100 are assumed, and that every such tornado then looks unwarned is the most it can do.
- **How much the real numbers would move** with any of these changes. That can't be known before the count.
- **The papers that couldn't be opened:** Simmons and Sutter 2008, Brotzge and Erickson 2009 and 2010, Stumpf and Stough 2024, Schoor 2018 (studio.m-anage.com is refused here). A report of the Commerce Department's inspector general on tornado warnings (www.oig.doc.gov) and a student paper (caps.ou.edu) were refused too. One of them could hold more than its summary says.
- **Brooks and Correia 2018:** I didn't reread it. Its numbers stand as the author has them.
- **Canceled warnings:** my sample had only ended ones. The earlier reader found canceled ones handled properly.
- **The match with SPC's files,** and the radar list from Iowa State. I used December's radar list, which matters only for the side finding on distance.
- **The width of the real ranges.** I took the author's 3 points as given.
