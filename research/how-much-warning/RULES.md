# When a tornado has been on the ground for ten minutes, does it still surprise the places it reaches?

The rules, written before counting. No warning has been laid over a tornado in this folder. The session that wrote them has read the results of the project's count of December 25 (branch `question-night-warnings`), which is about the place of touchdown only. Why night, distance and the years aren't counted here: `NOT-COUNTED.md`.

**Years: 2008 to 2022 only.** Nothing later is downloaded or opened. (One search summary showed a total that ran to the end of 2023. It isn't used or quoted.)

## Is it published?

**Not found as asked, but its neighbors are.** About a dozen searches for this question, December 28, 2026.

- **Closest: Stumpf and Gerard 2021** (Weather and Forecasting 36, "Threats-in-Motion") [read]. All 433 tornadoes from October 2007 to April 2020 with a path of at least 40 km or at least 30 minutes, 20,070 single minutes. 6 of 100 of those minutes had no warning before the tornado came. But tornadoes that were never warned are left out there, all minutes are in one pot, and the time since touchdown isn't shown.
- **Brooks and Correia 2018** [read]. All tornadoes from 2012 to 2016: about half warned in advance, 12.4 of 100 only while on the ground, the rest never. So it is known that some get their warning on the way. Which places still go without isn't said. They describe the Weather Service's own measure, the share of a tornado's minutes that were warned.
- **Simmons and Sutter 2008** [search summary]: people near the end of a long path can have more time than those at its beginning, even if it began without a warning. The idea is theirs.
- **Brotzge and Erickson 2009** [search summary]: 10.9 of 100 warnings from 2000 to 2004 came with the tornado or while it was on the ground.
- **Stumpf and Stough 2024** [search summary]: a method for minutes at each place, shown on one storm. Iowa State has a tool that draws it for single tornadoes.

journals.ametsoc.org refuses the papers of Simmons and Sutter, Brotzge and Erickson, and Stumpf and Stough. One of them could hold more than its summary says.

**What may be new:** the same tornado at its start and after ten minutes, all tornadoes that lasted that long, with the never-warned ones in. The page says "we haven't found it published" and names Stumpf and Gerard and Brooks and Correia beside the number.

**What to expect:** fewer without warning later on. That it falls is no discovery. The result is *how many are left*.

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

A warning is usually tens of kilometers long, so most of this doesn't matter, but at an edge it does. It may look better than it is: some times at county lines were surely worked out with even speed too. So three checks have a vote: the later place moved at random by these errors, only tornadoes with a recorded place within 2 minutes of the tenth (1,461), and **the end of the path instead of the tenth minute**, where place and time are in the record and nothing is worked out.

## Warned

- A place is warned if a tornado warning's shape valid at that minute covers it and has covered it for at least one full minute. Warnings that follow each other with at most one minute between them count as one. **Less than 5 minutes or none** is the share that counts.
- **A new tornado under an old warning counts as warned.** The people there had been told to take shelter, whatever storm it was sent for. So this is about places and people, not about whether a forecaster foresaw this tornado, and the page doesn't say otherwise. The check with one warning only has a vote.
- **The other way round:** a place on the way can lie under a warning that was on before the tornado began and only didn't cover its start. That's shown apart from warnings sent after it began.
- **Ten minutes more come by themselves:** one warning over the whole path gives the later place ten more minutes than the start. For the people there that's real. It doesn't mean that the warning was better, and the page says so.

## The numbers

1. **The number: of 100, how many places reached after ten minutes had less than 5 minutes of warning or none.** Called "few" below 10, "some" from 10 to 25, "many" above. Fixed now.
2. **The same tornadoes at their start**, and the difference.
3. Beside it: no warning at all at start, tenth minute and end; and of 100 tornadoes, how many were warned at both places, at neither, only at the start, only later (sent after it began, or on already).

Each tornado counts once. No strength or region has to be held equal, since both places belong to the same tornado.

**Ranges:** blocks of five days drawn again, 20,000 times, seed 20261228, 95%.

**Answer:** "fewer without warning later on" if the range of the difference lies below zero and each of these has the same sign and at least half the size, the mirror if above, else "can't tell":

- the end of the path instead of the tenth minute,
- a recorded place within 2 minutes of the tenth,
- the later place moved by the line's error (five times),
- EF2 and stronger,
- without the ten days with the most of these tornadoes,
- only first tornadoes of the day (none within 300 km earlier),
- one warning only.

All seven are shown, whatever they say. So is the number of minutes by which all starting times would have to be wrong, one way, for the difference to be gone.

**How many are needed?** With made-up warnings on these 3,361 tornadoes, where days share their luck: half a 95% range is 1.4 to 2.4 points for the number itself and 1.4 to 2.0 for the difference. The true difference lay in the range in 92 and 96 of 100 runs. Real ranges were a third wider in December, so about 3 points. That's enough to tell few, some and many apart, except close to 10 and 25. If the range crosses such a border, both words are named.

**Side findings,** called that, without an answer: strength, single years, light and distance. A group is shown from 100 tornadoes on 50 days. No group is said to be better or worse than another: `NOT-COUNTED.md` says why.

**First the test of the code:** `count.py old` must give December's shares for the years before 2012 within 2 points, by day and at night, for less than 5 minutes at the start point. If not, nothing else is run until the cause is found.

## What it can't show

- **Nobody knows beforehand that a tornado will last ten minutes.** These are 18 of 100 tornadoes, stronger than the others. For the rest the number says nothing.
- When a warning was sent, not whether it was heard.
- Tornadoes with a warning may be surveyed better and so get longer paths in the record. Then unwarned long ones are missing.
- Nothing about false alarms, and nothing about how well anybody worked.

## What the page may not say

- "You have ten more minutes", "after ten minutes you'll be warned", or any number as time to spare.
- That a tornado already on the ground is less dangerous, or that no warning means no danger.
- Our numbers beside the Weather Service's as if they were the same thing.
- Better or worse for a year, a region, a weather office, day or night.

It ends with what to do: **a warning means go now, even if you hear that the tornado is still in the next county. And if you hear of a tornado nearby but have no warning, don't wait for one.**

The mark is "Measured once".

## Before counting

`test_along.py` (9 tests) and `test_count.py` (14) pass on made-up tornadoes: a county line on the way, too short, hardly moved, impossible speed, warnings sent 3, 7 and 10 minutes after the start, an old warning over the start only and over the way only, the line's error, the count finding what was put in. `made-up.txt` has the whole count on made-up warnings. The real overlay refuses to start until a file `go` lies in the data folder.
