# Reader's findings: rules

Verdict: NOT YET

## 1. (must) The plan says no warning has been laid over a tornado yet. This project did exactly that on December 25, and the answers to A, B and C are lying there

RULES.md line 3 ("No warning had been laid over a tornado when this was written") and line 111 ("Nothing of it says how much warning there was"). Branch origin/question-night-warnings, research/night-warnings (RESULT.md, first.txt, second.txt, commits of 2026-12-25) laid the same Iowa State warning shapes over 20,153 tornadoes of 2008 to 2025.

It already has:
- A: night against day with strength, region, season, distance and period held equal. Warned before touchdown: -4.1 points in one half, -2.4 in the other. At 5 minutes or more: -3.4 and -2.3. Both halves undecided.
- B: by distance group (5 minutes or more, day): under 50 km 39.8 and 37.6 of 100, over 100 km 40.2 and 45.3.
- C: by period (5 minutes or more, day): before 2012 52.0 and 53.2, 2012 to 2018 35.3 and 38.9, from 2019 40.0 and 39.8.
- The joined chain, 2 km of tolerance, shifted times and first tornado of the day were all tried there too.

Line 5 ("2023 and later ... not downloaded, not opened") is also not true for the project: 259 days of 2023 to 2025 were counted there. The plan doesn't mention this work, and it isn't in main. So the night definition, the chain and the choice of checks can't be presented as made blind.

**What to change:** Rewrite line 3, line 5 and the last section. Name the December 25 count, its data and its numbers for A, B and C. Say who or what wrote this plan and whether they had seen them. Say that A, B and C1 are therefore a second count with other definitions (average along the path, dark instead of 2 hours after sunset, twilight left out), not a first look. Say that 2023 to 2025 are no longer untouched for this subject. Fix now what the page says if the two counts disagree, and that both are shown. Use the old count as a test of the new code: start point only, same definitions, must give about the same shares.

## 2. (must) "Known already" is wrong on two points, and the claim of what is new falls with it

Lines 24 and 26. The project's own KNOWN.md (question-night-warnings) records a paper it read in full: Anderson-Frey and Brooks 2021, whole country, all tornadoes of 2003 to 2017. Warned: 60.9 of 100 by day, 73.1 around sunset, 63.5 later at night. So "all tornadoes of 15 years instead of outbreaks or two years" is not new. And "night is worse" is not simply known: the plain share there is higher at night than by day, and night is worse only against what wind and moisture would suggest.

"Far from the radar is worse" comes from two years of data. The project's own count above points the other way or shows nothing (day, 5 minutes or more: under 50 km 37.6, over 100 km 45.3 in one half; 39.8 and 40.2 in the other).

**What to change:** Add Anderson-Frey and Brooks 2021 to the read papers with its three numbers. Take "all tornadoes of 15 years" out of what may be new. Replace "night is worse, far from the radar is worse" with what each source found, including that they disagree. What is left as possibly new: minutes along the whole path, and 2012 to 2022 in detail.

## 3. (must) A check can show that a result is an artifact, and the result still stays "clear". Minutes along the path grow with path length alone

Line 91: if a check flips the sign, the page only "says so next to the number". Concrete case for choice 2: one warning goes out 5 minutes before touchdown and covers the whole path. A tornado that lasts 0 minutes gets 5 minutes, one of 10 minutes gets 10, one of 20 gets 15, one of 40 gets 25 (computed with the plan's own rule: even spacing, average over points). The warning was equally good each time.

So if night tornadoes, or those of later years, last just 4 minutes longer on average at the same strength, the difference passes the "worth telling" line of 2 minutes without any difference in warning. Strength groups don't hold duration equal. This makes the side finding on strength come out big for the same reason.

**What to change:** Write that the start point is counted beside every one of the eight numbers and shown at the same size. Write that "clear" is taken away if any of these has the other sign or is less than half as big: start point only, EF1 and stronger, without the ten biggest days. For C also EF2 and stronger, for A also with first tornado of the day held equal. Give the average duration for each group compared (night and day, near and far, each year).

## 4. (must) The check of wrong minutes moves all tornadoes alike. The danger is a mistake in one group only, and one minute is enough

Line 85 moves all tornadoes 5 minutes earlier and later. That lowers or raises night and day together, so their difference hardly moves and the check looks reassuring. The project already found what matters: "If night's touchdowns had all been written just 1 minute too early, the difference would be gone (first half 2 minutes)" (question-night-warnings RESULT.md).

Touchdown times at night come more often from surveys and radar, and may be taken from the radar or the warning itself (this last part is unproven). In the same count 11 to 13 of 100 tornadoes had a warning that came at or within 10 minutes after touchdown. These flip with a small error in the time.

**What to change:** Add to the fixed checks, for each of A, B, C1 and C2: by how many minutes would the times of one group alone have to be wrong for the difference to vanish. Always print that number beside the result. Add a run with random errors of up to 5 minutes for each tornado (rounded times). Show "warning came within 10 minutes after the tornado" as its own share, not hidden inside "no warning".

## 5. (must) The check for wrong hours finds less than half of them, never looks at two hours, and its clean-up always pushes the same way

Line 84.

(a) The 40 and 80 minute moves are not chance. A tornado written one hour wrong and moved by 40 or 80 lands 20 minutes beside its true time, often still inside the same warning. Made-up run without any chance hits: with 45-minute warnings all wrong ones fit at 60, but 55 of 100 also fit at 40 and 54 at 80, so the surplus shows only 45 of 100 of the real errors. With 60-minute warnings it shows 34, with 30-minute warnings 69.

(b) Line 22 says many errors were one or two hours. In the same run a two-hour error was found 0 times of 100 at 60 minutes.

(c) Leaving out "all that fit at 60" removes only unwarned tornadoes, including those that fit by chance. Example: 1,000 tornadoes, 400 unwarned, 100 fit, 60 of them by chance. The share goes from 40 to 33 of 100, the truth is 36. That is the one-way push line 80 promises to avoid, and it is strongest on days full of warnings, so it differs by group.

**What to change:** Measure the fit at every 10 minutes from 180 earlier to 180 later, and take the bump at 60 and at 120 above a smooth curve through the moves far from both. Give earlier and later separately (summer time typed as standard time goes only one way). Correct for the blur with the warned tornadoes: how many stay warned when moved 20 minutes. Call the run with the fits left out "the most it could change", not a corrected result, and add one where as many are left out at random as fit by chance. Give the surplus for each compared group.

## 6. (must) Several main numbers aren't defined, so they could be chosen after seeing results

- C2, line 68: "the trend as a straight line" doesn't say whether it runs through 11 yearly values or all tornadoes, whether years weigh equally or by tornadoes, or how same strength enters. A year with many tornadoes at one end changes the slope.
- Line 64: no rule when a strength group is empty in a drawn sample or a year, and none for whether twilight tornadoes count in the shares. The last check in line 89 needs 4 strengths x 5 regions x 4 seasons = 80 cells for night and for day. The earlier count had 132 night tornadoes of EF3 and more in 18 years, so many cells must be empty.
- Line 89, "only the warning in force at t, without the chain": from its first issue, from its first shape covering the point, or from its newest update? For a point covered at 20:00 with an update at 20:15 and the tornado at 20:20 that's 20 or 5 minutes. With two warnings on at once it isn't said which counts.
- "Five parts of the country", "four seasons" and "first tornado of a day" (of the country, the state, within some distance?) have no definition. First of the day changed the night difference from -2.3 to -7.1 points in the earlier count.
- The county map doesn't say which number is colored, or whether a tornado counts with its whole path or only its points in that county.

**What to change:** Write one line for each: the formula of C2, with weights; fixed strength shares from all tornadoes counted, twilight in or out; what happens with an empty cell (for example: leave out that cell on both sides and report how many tornadoes were lost); minutes of a single warning run from when any of its shapes first covered the point without a break, and the earliest counts if several are on; borders of regions and months; first of the day = no earlier tornado within 300 km from 12 to 12 UTC (as in the earlier count); the county's number and which points count.

## 7. (must) C1 compares 4 years with 11, but its range knows only days. Ordinary ups and downs between years would be called "clear"

Line 74 draws days for all numbers, and line 89 gives whole years only "for C2 also". Made-up run: 15 years with no step in 2012, 80 days a year, years that differ by chance by 3 points of 100. C1 comes out "clear" at 99.4% in 9 of 100 runs, with 5 points in 24 of 100. Allowed are 0.6. With no difference between years it was 0. Only four years lie before 2012, and one of them has April 2011.

**What to change:** For C1 as well: draw whole years on each side, and give every single year's number. Call C1 clear only if that range leaves out zero too, and if no single year of the four carries it (leave each out once). Say on the page that four years are few.

## 8. (must) Distance from the radar can come out big, or upside down, only because of which tornadoes get recorded

The plan puts the recording problem down for years (line 104) and in general (line 103), but not for B. Radars often stand near weather offices and cities. A weak, short tornado there is more likely to be found and surveyed than one 90 miles out. Such tornadoes are the ones without a warning. So near the radar "no warning" rises, and far away the missed ones are missing from the list as well.

The project's own count looks like this: 5 minutes or more by day in 37.6 of 100 under 50 km, 45.3 beyond 100 km. That recording is the cause is unproven; that the direction can turn is shown. A page could then say people far from a radar are better warned.

Line 104 is also too sure: "The EF1 and stronger check is there for it". If better surveys turn former EF0 into EF1, that check has the same fault (unproven here).

**What to change:** Add to B: "If far away comes out equal or better, the page says that this record can't show it, because weak tornadoes far out are recorded less often, and it never says people far from a radar are warned as well or better." Give the number of recorded tornadoes per area for each distance ring and strength beside B. Main check for B: EF2 and stronger. In line 104 write "helps, but doesn't settle it" and add EF2 and stronger.

## 9. (must) The page could make somebody think they have that many minutes. No sentence forbids it

The title and the goal speak of "people", but every tornado counts once, and in the earlier count more than half were EF0 or unrated, wherever they were. An average with zeros describes nobody: there, about 45 of 100 tornadoes had no warning at touchdown and the warned ones had about 14 minutes in the middle, so an average near 8 is hardly anyone's case.

A county map with "13 minutes" invites waiting. The project's own rule (research/RULES.md, section 5) says: nothing that lets anybody feel safe in a warning; if a result could, it's written the other way round, with what to do. The plan has no such line, and it never counts how many had under 5 minutes.

**What to change:** Add a fourth number, always shown first: the share with less than 5 minutes or none. Add a list of sentences the result can't support:
- "People had X minutes" (it's tornadoes, and the time of sending, not of hearing).
- "You have X minutes", or any use of the average as time to spare.
- Our minutes beside the Weather Service's or the published 13, 15 and 18.5 (chain, path average and strict shape count differently).
- "Warnings got worse or better since 2012", or "because of" the change, the night or the distance.
- One county or weather office warns better than another.
- A gray or good county is safer.
And fix the closing sentence: a warning means go now, at any hour, in any county.

## 10. (should) County map: when tornadoes come in clumps, a map of identical counties still shows "different" ones

Lines 97. Made-up map of 600 counties that are all exactly like the country, ranges by drawing days again, 10% false discovery rate. With 20 tornadoes on 10 days (2 a day, sharing luck) at least one county was falsely called different in 95 of 100 maps, about 12 counties each. With 30 on 15 days in 48 of 100. Allowed are 10 of 100. With one tornado per day it was fine. Drawing 10 days again is too few to trust the ends of the range. Counties also differ in strength mix, and the color doesn't hold strength equal.

**What to change:** Before the map is drawn: at least 20 different days, not 10, or test each county by drawing its days from the whole country's days instead of its own. Compare with what the country has for the same mix of strengths. Try the method first on a made-up map without differences and write down how many counties it falsely names.

## 11. (should) No script, no test and no made-up run yet, and the plan doesn't say what it could detect

The branch has only RULES.md. The project's rules (research/RULES.md, section 2) ask for a run on made-up data first and for how small a difference could still be seen; section 4 asks for a fake control. My estimate from the earlier count: its range for night was 5.3 points either way (98.3%, 2,020 night tornadoes). With all days of 2008 to 2022 and 99.4% that's still about 4.6 points. The differences found then were 2 to 4 points. So for A "we can't tell" is the likely answer, and "no difference worth noting" is hard to reach.

**What to change:** Before counting, push the script with tests on made-up tornadoes: a county line with two time zones, an update that cuts a point out, a point put back, two warnings at once, a gap of 1 and of 2 minutes, a warning in the minute of touchdown. Deal night and day out at random within the groups: nothing may come out clear. Write the expected width of each main number into the plan, and that "we can't tell" for A is no "no".

## 12. (should) The ends of a 99.4% range rest on about 6 of 2,000 draws, and neighboring days are treated as unrelated

Line 74 and 75. Beyond each end lie 2,000 x 0.0031 = 6 draws. In a made-up run the end landed anywhere from 2.5 to 2.9 standard widths instead of 2.73, only through the random seed. So "clear" can depend on the seed. With 20,000 draws it's 2.66 to 2.80. No seed is named. The project's rule also says neighboring days stay together, and the earlier count used blocks of five days and noted that ranges from single days come out too narrow.

**What to change:** 20,000 draws, a seed written down now, and blocks of five neighboring days as the unit for the main ranges. Keep single days as a check.

## 13. (should) Joining pieces: a long tornado can count two or three times, and nothing says when the count is wrong

Line 36 joins only within 3 minutes. If one office ends its piece at 22:15 and the next office begins at 22:20, the two stay apart. The second piece then counts as a tornado of its own, with a long warning, since the first was already on the ground. The other way round, two tornadoes of one storm that end and begin within 3 km and 3 minutes become one. The record itself says which county and office a path goes on to (the "other county" and "other office" columns; from memory, I didn't open a file). Line 28 compares the number with the yearly SPC files but sets no limit.

The text also doesn't say that the zone is added before joining. At a zone line the next piece looks an hour off.

**What to change:** State the order: times to UTC first, then join. Use the record's own "other county" columns as the first rule and 3 km and 3 minutes only where they are empty, or give that as a check. Set a limit now, for example: within 3 of 100 of SPC's number in every year, else stop and find the cause before any warning is laid over anything.

## 14. (should) The time zone rule is taken for granted, and there's a free test for it

Line 38: all times are standard time, and the hours in the zone are added. One wrong zone turns a warned tornado into an unwarned one, or day into night, for a whole county or office. The plan's look at the files (line 111) doesn't mention zones. Whether rows with a summer time zone, or without a number, occur from 2008 on is unproven. The SPC files give the same tornadoes in one zone (Central standard time).

**What to change:** Before any overlay: list all zone values and how many rows each has, and what happens to one without a number or with summer time. Match start points with SPC and compare the UTC times by state and year. Report how many differ by whole hours. This needs no warnings, so it can be done now.

## 15. (small) 12 to 12 UTC does cut nights in two in winter

Line 74 says it doesn't. Computed sun height at 12:00 UTC on December 16: Memphis -12 degrees, dark until 12:34. Dallas -17, dark until 12:56. Oklahoma City -18, dark until 13:05. Tornadoes of one early morning at 11:50 and 12:10 UTC would be two independent days.

**What to change:** Blocks of five days (above) mostly cure it. Else take 15 to 15 UTC. Drop the claim either way.

## Checked

I read all 111 lines of research/how-much-warning/RULES.md at 0106424c0. There are no scripts beside it. I also read the project's general rules (research/RULES.md on question-first-storm), the plan, code, known list and written results of question-night-warnings, and how the app reads the warning archive.

The seven choices:
1. First of several unbroken warnings, capped at 60: acceptable and fixed in advance. In the earlier count joining changed the share with 5 minutes or more by only 0.2 to 0.3 points. "The warning in force" needs a definition, and one check with the cap at 45 or with none would do no harm.
2. Average along the path: this is the weak one. It grows with duration alone.
3. Night = sun more than 6 degrees below the horizon: fine and fixed. But the earlier results for other cuts were already there, and the twilight and evening tornadoes must always be shown, since evening was warned best.
4. Eight numbers at 99.4%: the arithmetic is right (0.05 / 8). The unit and the number of draws are not enough, above all for C1.
5. Not correcting wrong times is right. The estimate against chance doesn't work as written.
6. EFU with EF0: fine. It keeps the group the same before and after 2016. The open problem is EF0 against EF1 over the years.
7. 20 tornadoes on 10 days: too few days.

Handled properly already: counties instead of shapes before October 2007 (it starts in 2008), points cut out by an update, warnings after touchdown count as 0, canceled warnings, the cut at the end of 2022.

Own runs on made-up numbers only: the wrong-hour check, path length, the ends of the range, the year step, the county map, the height of the sun at 12 UTC. I did no overlay, no downloads and no calls to weather services, and I changed nothing in the repository. My two small scratch scripts folders are deleted.

## Not checked

I didn't open any Storm Events, SPC or warning file. So these are unproven: the zone values from 2008 on, the \"other county\" columns (from memory), how often pieces fail to join, whether every warning from 2014 to 2022 has a shape (the plan states it only for 2008 to 2013), and whether survey changes moved EF0 to EF1.

I couldn't reread the quoted papers. Numbers from Chamberlain, Brotzge, Brooks and Correia and Donavon stand as the plan has them; Anderson-Frey and Brooks 2021 stands as the project's own known list has it.

I did read written results of the December 25 count, because the plan's statement that nothing had been counted had to be checked. Whoever does the count should be told that these numbers are now in this report too.

The radar list and the census centers weren't checked. My estimate of 4.6 points for A is scaled from another definition of night. The made-up runs use simple assumptions (warnings of fixed length, 80 tornado days a year, days that share luck), so the direction is safe but the exact figures aren't.
