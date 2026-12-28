# Readers' findings: river-crest

Verdict: NOT YET

## 1. (must) The sentence for the page isn't written, and a line about the crest alone can mislead somebody at a river whatever question 3 says

PLAN.md and LAST-RULES.md only say the line 'gives a range and not a number'. They don't say which range. numbers.csv holds two: the tested band (number ± 2 hours or a third) and low/high (the middle 8 of 10). The second is never judged on 2022 to 2024, and at 72 of the 182 picked gauges it reaches outside the tested band. So the wording can still be chosen after the result.

The danger is in the author's own open years. Up to 50 km², flood stage comes 1.5 h (middle) after the middle of the heaviest 3 hours. That is the moment those 3 hours end. So at about half of those floods the river was at flood stage before anyone could know that the heaviest rain was over. At 50 to 100 km² it's 2.5 h. Over all sizes, 4% were at flood stage before the middle of the heaviest rain and 9% within an hour after it. The crest came 5 h (middle) after flood stage.

'Highest 6 to 12 hours after the heaviest rain' on a flood warning's page reads as 'I have 6 hours'. It also speaks for one gauge, while side creeks and roads in the same warning flood sooner. No question judges the time to flood stage. In the closed count, count.py prints it as a single middle for all floods: not by size, not for the picked gauges.

**What to change:** Before opening, write the exact sentence into LAST-RULES.md, with the range it uses: the tested band, nothing else.

Decide now what a 'yes' allows. My advice: no line about the crest on a flood warning's page, whatever comes out. At most a look back at past floods on the gauge's own page, with the time to flood stage first and the crest second.

Have count.py print the time to flood stage (middle, lowest tenth, share within 1 hour and before the heaviest rain) by size and for the picked gauges. Fix now that there's no line where the lowest tenth is under a set number of hours.

## 2. (must) Question 3 can turn to 'yes' through fast rivers, where 'right' is close to certain by itself

The heaviest 3 hours must lie wholly before the crest, so the smallest possible lag is 1.5 h (tried with numbers(); the 0.5 floor in the plan can never be reached). For a gauge with the number 3.5, 'right' is 1.5 to 5.5 h, which leaves only one side to miss on.

Up to 100 km² the window is 6 h plus the rise. I put the heaviest 3 hours at every place of that window in turn. With the number 3.5, 'right' came in 100, 83, 71 and 62 of 100 places for a rise of 1, 2, 3 and 4 h.

55 of the 182 picked gauges have a number of 3.5 h or less. They had 134 of the picked gauges' 728 floods in 2018 to 2021 (18%). If those are right 95 in 100 times, the other gauges need only 70.5 in 100 for the whole to reach 75. The rehearsal points the same way: up to 50 km² the own number was right 81 in 100 times and the plain size's number 78 (32 floods).

The rehearsal's question 3 stood at 75.7, right at the limit, so this can decide the answer.

**What to change:** Fix before opening: a 'yes' counts only if at least 3 of 4 also holds at picked gauges with a number above 3.5 h, and a line may be proposed only for those.

Also print for the same floods what chance gives: for each flood, the share of places in its own window that would have been 'right', and own minus that. It needs only begin, crest and km2, which are in the lags file already, so it can be tried on the open years today.

## 3. (should) The 33 in 100 from the wrong rain isn't the chance level of the picked gauges or the small rivers

It comes from the 58 gauges with six or more wrong-rain crests of 10 mm. Those are mostly places with long windows or much rain. By place in the window, taking the rise as roughly as long as the number (my assumption, the real rises aren't in the repository), chance comes to about 42 in 100 at the picked gauges, 51 at those with 3.5 h or less, and 30 to 35 at large rivers. 'Up to a third' is therefore too low for fast rivers.

In the study's favor: on 642 made-up rivers with rain that had nothing to do with the crest, only 2 were picked (0.3%), and question 2 gave +3 points. So chance alone can't produce a 'yes' to question 3, and question 2 is nearly free of it.

The '55 from the right rain' in LAST-RULES.md is printed by no script and isn't in open.txt.

**What to change:** The sentence stays fair as a look back ('in past floods with rain here ...'). It isn't fair as a sign that the rain tells the crest. Replace 'up to a third' by the chance per flood from the point above, by size and for the picked gauges. Put the calculation of the 55 into count.py or take the figure out.

## 4. (should) A few gauges can carry question 3, and side results have no consequence

Every flood weighs the same. In 2018 to 2021, 28 of the 182 picked gauges had half of the floods and 10 had 24% (the top one 26 floods). 51 had none at all, yet would get the line too.

Gauges above flood stage in more than 5% of the hours were left out in the open years, but nothing checks that in 2022 to 2024. If one gauge's zero shifts and it brings 40 false floods, right 2 in 10 times, 75.0 becomes 71.2.

'Every gauge weighing the same' is printed only for all gauges, not for the picked ones. PLAN.md asks for each result without its biggest block, but no rule says what happens if the answer changes there.

**What to change:** Fix now: a gauge above flood stage in more than 5% of the closed hours is left out and named. For question 3, also print every gauge weighing the same, and the result without the gauge with the most floods. Say beforehand that a 'yes' which falls below 3 of 4 in one of these, or without the biggest block, counts as undecided. Say too that the line is for all gauges that qualify beforehand or for none, with no gauge taken out or added afterwards.

## 5. (should) The fastest floods are thrown out as slips, and nobody counts them

The rule 'a single hour that sticks out by more than half of the rise is a slip' also hits real flash floods. Made-up creek: 1 ft to 9 ft within an hour, 4.6 ft an hour later. crests() finds nothing, and the whole flood is gone. With 5.1 ft an hour later it is found. It's in PLAN.md, so it isn't a fault of the code. But it makes small rivers look slower than they are, for the crest and for flood stage, which is the unsafe direction. Neither events.py nor closed.py prints how many crests at or above flood stage fall out this way or through gaps.

**What to change:** Leave the rule. Count and print the dropped crests by reason and size class, on the open years now and in closed.py. If more than a few in 100 fall out in the smallest class, say so beside every number for small rivers.

## 6. (small) The range: the wider one counts, not the worse one, and close calls hang on the draw

both() picks by width. By days 69.9 to 80.0 and by gauges 70.2 to 80.5 would count as 70.2, a 'yes', although the other lower end is under 70. That didn't change a verdict in 180 made-up ones, so it's rare.

With other random draws, 3 of those 180 verdicts changed, all within about 0.3 points of a limit.

Days and gauges are drawn one at a time, never together. For question 1 in the rehearsal, both together would be about 15.7 points wide instead of 14.4 (rough calculation).

**What to change:** Take the lower of the two lower ends and the higher of the two upper ends, with 20,000 draws. Write it into the list of how the count is made.

## 7. (small) Floods without rain aren't shown for the picked gauges

judge() drops every flood with an empty lag. It prints the total only for all gauges, and doesn't separate 'under 10 mm' from 'rain unknown'. In the rehearsal it was 1 of 416, so it hardly matters there, but the page's sentence would speak of floods and not of floods with rain.

**What to change:** Print both reasons, for all and for the picked gauges, and question 3 once more with floods under 10 mm counted as wrong. The sentence has to say 'floods after rain'.

## 8. (small) Three statements and one missing check

(a) LAST-RULES.md says nothing of 2022 to 2024 has been loaded, no level. levels.py loads each gauge's whole file, 1980 to 2024, into memory and then cuts it. Nothing later was kept or looked at, which is something else.
(b) 'Area, slope and built-up land together, 37 in 100' is in truth the rule from all six land figures ('all of the land' in open.txt).
(c) The floor of 0.5 h in PLAN.md is never reached; the smallest lag is 1.5 h.
(d) rain.block() takes size, number type, factor 0.1 and the missing value for granted. Nothing checks that the rain files of 2022 to 2024 are built the same way. Another factor would quietly shift the 10 mm limit.

**What to change:** Correct the three statements in LAST-RULES.md. In fetch.py, compare the file description (.zarray, .zattrs) of 2022, 2023 and 2024 with that of 2021 before the first block, and stop if it differs.

## Checked

Read in full: PLAN.md, LAST-RULES.md, KNOWN.md, open.txt, rehearsal.txt and all scripts of the folder at 6af5960f. I also recalculated from numbers.csv and gauges.csv.

(1) Does count.py do what PLAN.md says? Yes.
- judge(): I worked out the three verdicts a second time from PLAN.md's table on 60 made-up sets of floods. 177 of 180 were the same; the 3 others lay on a limit and differ only through the random draw.
- used(): the borders are right. 3 of 10 without rain stays, 4 of 10 goes, 6 usable stays, 5 goes.
- The closed branch of count.py runs through on a made-up file.
- lags.py on a made-up gauge with rain at known hours gave exactly the known lag 4 of 4 times and the known hours to flood stage.
- numbers.csv: 642 gauges, 7,634 usable of 7,817 high waters, 182 picked, and 'picked' fits its rule at all 642.
- made_up.py runs: rivers of one size alike give question 2 no advantage (0.90 against 0.92 and 0.68 against 0.69).

(3) The list 'where PLAN.md leaves room': I found nothing chosen in the result's favor. Between the commit made before the open results and the one with them, count.py changed only in two lines about dates. Flood weights don't help it (63.1 against 63.2 with every gauge the same). What's wrong with the list is what's missing from it, see the findings.

Same event twice: crests at one gauge are at least 72 hours apart, and one storm at many gauges is handled by the five-day blocks. The window that ends at the crest matters little for rain in several bursts within a day: 0 to 2 points on made-up rivers.

How close it will be: with about 546 floods at picked gauges and a true rate like the rehearsal's 75.7, my rough simulation says 'yes' in 56 of 100 cases. So question 3 is close to a coin toss, and small rules matter.

Both musts can be cured without opening anything. The limits themselves needn't change.

## Not checked

- The real open-year levels and rain aren't in the repository, so open.txt and rehearsal.txt couldn't be recalculated. The chance level at the picked gauges is an estimate for that reason, and how many real floods the slip rule drops is unknown.
- closed.py, fetch.py closed and lags.py closed were only read, not run, as asked. Nothing of 2022 to 2024 was opened.
- Not run: clock_check.py, land.py, gauges.py and levels.py. That the levels are in UTC and the rain's hour is the hour that ends then is taken from the author.
- Already published? Three short searches found no study of the same question for many US gauges. Two papers that could be close couldn't be opened from here (egusphere-2026-2731 and OSTI 1811374). The weather service's forecasters have long worked with a response time for each river (from memory, not looked up), so an entry shouldn't call 'a gauge has its own number' new, only how often it holds in later years.
- Whether five-day blocks that start on other days change the ranges: it needs the real data. The author can try it in the rehearsal.

My worktree and Python environment are removed. No commits, no pushes.
