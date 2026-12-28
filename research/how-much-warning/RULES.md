# When a tornado has been on the ground for ten minutes, how much warning has the place where it is then had?

The rules, written before counting, third version after a second reading (`readers/question-d.md` on the branch `readers-december-28`). No warning has been laid over a tornado in this folder. The session that wrote them has read the results of the project's count of December 25 (branch `question-night-warnings`), which is about the place of touchdown only. Why night, distance and the years aren't counted here: `NOT-COUNTED.md`.

**Years: 2008 to 2022 only.** Nothing later is downloaded or opened. (One search summary showed a total that ran to the end of 2023. It isn't used or quoted.)

## Is it published?

**Not found as asked, but its neighbors are.** About a dozen searches for this question, December 28, 2026.

- **Closest: Stumpf and Gerard 2021** (Weather and Forecasting 36, "Threats-in-Motion") [read]. All 433 tornadoes from October 2007 to April 2020 with a path of at least 40 km or at least 30 minutes, 20,070 single minutes. 6 of 100 of those minutes had no warning before the tornado came. But tornadoes that were never warned are left out there, all minutes are in one pot, and the time since touchdown isn't shown.
- **Brooks and Correia 2018** [read]. All tornadoes from 2012 to 2016: about half warned in advance, 12.4 of 100 only while on the ground, the rest never. So it is known that some get their warning on the way. Which places still go without isn't said. They describe the Weather Service's own measure, the share of a tornado's minutes that were warned.
- **Simmons and Sutter 2008** [search summary]: people near the end of a long path can have more time than those at its beginning, even if it began without a warning. The idea is theirs.
- **Brotzge and Erickson 2009** [search summary]: 10.9 of 100 warnings from 2000 to 2004 came with the tornado or while it was on the ground.
- **Brotzge and Erickson 2010** ("Tornadoes without NWS Warning") [search summary]: has a figure of warned and unwarned tornadoes by path length. One summary said that less than 10 of 100 paths of 20 km and more stayed unwarned, without clearly naming the source. It's the nearest published figure, and the page names the paper beside the number.
- **Schoor 2018** (29th Conference on Severe Local Storms, 13B.4) [search summary]: scores each tornado in pieces of 5 minutes from touchdown on, unwarned pieces included. Close to this idea.
- **Stumpf and Stough 2024** [search summary]: a method for minutes at each place, shown on one storm. Iowa State has a tool that draws it for single tornadoes.

journals.ametsoc.org refuses the papers of Simmons and Sutter, Brotzge and Erickson, and Stumpf and Stough, and studio.m-anage.com refuses Schoor's. One of them could hold more than its summary says.

**What may be new:** the same tornado at its start and after ten minutes, all tornadoes that lasted that long, with the never-warned ones in. The page says "we haven't found it published" and names Stumpf and Gerard and Brooks and Correia beside the number.

**What to expect:** the share falls after the start. That is no discovery. The result is *how many are left*.

## The tornadoes

Data, time zones, joining of county pieces and all their checks are as in `NOT-COUNTED.md` (Storm Events; Iowa State's warnings with every change of shape; lower 48 states).

Counted is every tornado that

- was on the ground for **at least 10 minutes** by the record,
- was **at least 2 km away** from its start by then (nearer, it's still the same place),
- has no piece with an impossible speed.

**That's 3,361 tornadoes on 1,033 days.** Left out: 14,700 shorter ones, 255 that hardly moved, 34 with odd speeds.

## The two places

- **Start:** where and when it began.
- **After ten minutes:** where it was exactly 10 minutes later. Between two recorded places the way is taken as straight and the speed as even. Recorded places are the start and end of every county piece, each with its own time.

**How wrong is that?** Tried on tornadoes with recorded places in between: those were forgotten, the line drawn from first to last, and compared (795 places, 5 to 15 minutes after the start; `places.txt`):

| | half | 90 of 100 | 95 of 100 |
|---|---|---|---|
| off by | 1.4 km | 3.3 km | 4.0 km |
| of it beside the line | 0.5 km | 1.9 km | |
| along the line, in minutes | 0.8 | 2.7 | 3.5 |

Some times at county lines were surely worked out with even speed too, so it may look better than it is.

What the record knows about the tenth minute: for 1,135 tornadoes it's within 2 minutes of the end, for 326 a recorded place lies there while the tornado went on, and **for 1,900 the place is worked out**. For those only the run with moved places tests the guess. All three groups are shown.

553 tornadoes lasted exactly 10 minutes by the record, many of them rounded. The number has 10 and more. A check with 12 and more (2,504) has a vote, 15 and more (1,810) is shown.

## Warned

- A place is warned if a tornado warning's shape valid at that minute covers it and has covered it for at least one full minute. Warnings that follow each other with at most one minute between them count as one. **Less than 5 minutes or none** is the share that counts.
- **A new tornado under an old warning counts as warned.** The people there had been told to take shelter, whatever storm it was sent for. So this is about places and people, not about whether a forecaster foresaw this tornado, and the page doesn't say otherwise.
- **The other way round:** a place on the way can lie under a warning that was on before the tornado began and only didn't cover its start. That's shown apart from warnings sent after it began, and from those sent in the very minute.
- **Only warnings that have to do with this tornado** (a check with a vote): those sent from its first minute on, and those that lay over its start when it began. A warning for another storm that only lies farther along the way then doesn't count.
- **Ten minutes more come by themselves:** one warning over the whole path gives the later place ten more minutes than the start. For the people there that's real. It doesn't mean that the warning was better, and the page says so.

## The number

> **Of 100 tornadoes that lasted at least ten minutes, N had given less than 5 minutes of warning or none to the place where they were at the tenth minute.**

One place for each tornado, each tornado once. Always with its 95% range, as "1 in N", and with "nobody knows beforehand how long a tornado will last". Right beside it stands **the share over all places from the tenth minute to the end** (at most 1 km apart, the average for each tornado, each tornado once).

**A word for it, fixed now:** "some" from 10 to 25, "many" above. Below 10 there is no word, only the number: "few" would sound like safety. If the range crosses a border, both are named.

**The word stands only if every one of these checks gives the same word or lies within 3 points of the number.** Each is printed with its own share and range:

1. recorded places only (within 2 minutes of the tenth),
2. places moved by the line's error, average of five times,
3. one warning only,
4. only warnings that have to do with this tornado,
5. all times 5 minutes earlier, start and later place together,
6. all times 5 minutes later,
7. wrong hours taken off, the most it can be (below),
8. 12 minutes and longer.

Otherwise the page gives the number and the spread of the checks, without a word. **That's quite possible:** with times 5 minutes earlier, "less than 5 minutes" is nearly the same as "less than 10 minutes" in the real ones, so check 5 asks a lot. In both made-up runs it alone took the word away. It stays, because the record's times are that uncertain.

Shown without a vote: all times 1 and 3 minutes earlier and later, the end of the path, the three groups of the tenth minute, 15 minutes and longer.

**Wrong hours.** A tornado written down an hour off looks unwarned and lifts the number. Tornadoes unwarned at both places are moved by every 10 minutes up to 180. The most that can be wrong hours: what would be warned (at one of the two places) if moved by 60 or 120 minutes, less what would be if moved by 180 the same way, both ways added. Storms that last make this too high rather than too low. These tornadoes are taken off, from the number and from the total.

## Beside it: the start

The same share at the start and the difference. The answer is named after what is measured: **"fewer with less than 5 minutes or none"**, if the 95% range lies below zero and these have the same sign and at least half the size: end of the path, recorded places only, moved places, EF2 and stronger, without the ten days with the most of these tornadoes, first of the day only (none within 300 km earlier), one warning only. "And fewer without any warning" is added only if the difference in "none at all" has its own range below zero. Otherwise "can't tell".

**The fake control:** the same warnings over two places where no tornado was at that minute, the start itself ten minutes later, and the place equally far on the opposite side. What falls there too comes from time passing and from the size of warnings. **The page never gives the fall without saying how much of it the start itself shows ten minutes later.** In the made-up runs that is nearly all of it.

Also shown: none at all at start, tenth minute and end, and of 100 tornadoes how many were warned at both places, at neither, only at the start, only later (sent after it began, in that minute, on already).

**Ranges:** blocks of five days drawn again, 20,000 times, seed 20261228, 95%. Expected: about 3 points either way.

**Side findings,** called that, without an answer: strength, single years, light and distance, from 100 tornadoes on 50 days. No group is said to be better or worse than another: `NOT-COUNTED.md` says why.

## First the test of the code

`count.py december` counts December's groups again: its days, the start point only, one warning's own minutes, night from 2 hours after sunset to sunrise. Share with 5 minutes or more:

| of 100 | day, first half | day, closed half | night, first | night, closed | all four together |
|---|---|---|---|---|---|
| 2008 to 2011 | 52.0 | 53.2 | 53.9 | 54.0 | 53.0 |
| 2012 to 2018 | 35.3 | 38.9 | 35.9 | 40.6 | 37.9 |

**Passed** if each of the eight is within 2 points and each "together" within 1. Then the script writes a file, and without that file `along.py` neither lays warnings nor counts. If it isn't passed, the cause is looked for, and every change to the code is written down here before any of the new numbers is seen.

## What it can't show

- **Nobody knows beforehand that a tornado will last ten minutes.** These are 18 of 100 tornadoes, stronger than the others. For the rest the number says nothing.
- When a warning was sent, not whether it was heard.
- Tornadoes with a warning may be surveyed better and so get longer paths in the record. Then unwarned long ones are missing.
- **Wrong times in the record make the number too high.** A tornado written an hour off looks as if nobody had been warned.
- Nothing about false alarms, and nothing about how well anybody worked.

## What the page may not say

- "Surprised", or "of 100 places". It's one place for each tornado, and whether anybody was surprised isn't measured.
- "Few", "only" or "most were warned".
- "You have ten more minutes", "after ten minutes you'll be warned", or any number as time to spare.
- That a tornado already on the ground is less dangerous, or that no warning means no danger.
- Our numbers beside the Weather Service's as if they were the same thing.
- Better or worse for a year, a region, a weather office, day or night.

It ends with what to do: **a warning means go now, even if you hear that the tornado is still in the next county. And if you hear of a tornado nearby but have no warning, don't wait for one.**

The mark is "Measured once".

## Before counting

29 tests pass on made-up tornadoes, 15 of them for this question: a county line on the way, too short, hardly moved, impossible speed, warnings sent 3, 7 and 10 minutes after the start, warned 4 minutes ahead everywhere, an old warning of another storm, one that ends as the new one is sent, one in the very minute, wrong hours, words at the borders, the test against December saying yes and no, and a rehearsal with files made like Iowa State's. `made-up.txt` has the whole count twice on made-up warnings with shapes.

`get.sh` gets the data, one file at a time, and names the versions of NOAA's files. The warnings of the year before and after are read too, never after 2022. The real warnings are laid only once a file `go` lies in the data folder. The questions of `NOT-COUNTED.md` ask for a file of their own.
