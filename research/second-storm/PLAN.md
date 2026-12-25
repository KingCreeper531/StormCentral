# The rules for two questions

Written 2026-12-25, before any of these numbers was counted.

## Data and days
NOAA's archive of the radars' storm list, 2016 to 2025, days from 12 to 12 UTC, as in `../hail-size/PLAN.md`: a cell counts only at the radar nearest to it, 10 to 200 km away; only cells with some hail are listed. The same two halves of days: the first to look at, **the second opened once.** Its days were opened before for another question (sizes in reports), never for these two. The tornado AI's shut days are in neither.

**A storm** is a number at one radar without a gap of over 15 minutes or a jump of over 15 km. Between scans it moves in a straight line. **A storm with large hail:** 1 inch or more on the radar.

# 1. Another storm behind it

**Places:** points every 0.2 degrees north and 0.25 east with 1,000 people or more within 10 km, nearest radar 10 to 190 km away.

**A visit:** the time during which a storm is within 10 km of the place, with 1 inch or more on the radar in a scan within that time. Visits that overlap, or lie less than 10 minutes apart, are one. **It's over** when the last storm of the visit is more than 10 km away.

**Counted are only visits whose last storm is still listed in a scan after that:** then the card would say "moving away from you". Storms that end or lose their number over the place are told apart.

**Another storm:** within two hours after the end a new visit begins, by a storm that, when it comes, is 20 km or more from every storm of the first visit. Each of those is taken where it then is, or would be on its course (its last four scans). So neither a new number, nor another radar taking over, nor the first storm swinging back can count.

**The main number:** of 100 such visits, how many were followed by another storm with large hail within two hours.

**Split at the end of the visit** by the listed cells of the last 10 minutes around the last storm:
- **alone:** fewer than two others within 50 km,
- **line:** not alone, five or more with itself within 100 km, and their spread along the longest direction is 3 times that across it or more,
- **group:** all others.

**Shown beside it:** within 30, 60 and 180 minutes; 1.5 inches or more; whether the next storm was already on the list at the end of the visit, and how far away; season, region, time of day; weighted by people; each first storm counted once; without the biggest day.

**The fake test:** the ends of visits are dealt out again among the places visited on that day. If the number stays the same, the storm that passed says nothing, only the day does.

**A check of the gaps:** on five days of the first half, the same count from Iowa State's list, which the app reads.

**What the card may say.** A number, only if in the second half the 95% range is no wider than 10 points, the share is 5 of 100 or more, and it lies within 3 points of the first half's. Alone, group and line get numbers of their own only if each has 300 visits on 30 days or more in the second half and the ranges of alone and line don't overlap in either half. Below 5 of 100 the card gets no number, and **never a sentence that it's over.**

# 2. Small now, large within half an hour

**A moment:** each scan of a storm with 1.00 inch or less (and some hail). Each storm weighs once: its moments share the weight. Storms lying in a day's first hour or last hour are counted with the scans outside the day.

**It grows:** within 30 minutes the same storm has 1.5 inches or more on the radar. Counted twice: by its number alone, and **with new numbers joined**: a storm that ends goes on in one that begins within 15 minutes and 10 km of where it would be on its course. **The second one counts.** A storm that ends within the half hour without growing counts as "no".

**The main number:** of 100 moments with **1.00 inch**, how many grow to 1.5 or more within 30 minutes. Beside it: moments with 0.75 and with 0.50 or less; within 15 and 60 minutes; to 1.00 and to 2.00 inches; bigger than 15 minutes before or not; season, region, time of day; without the biggest day.

**On the ground:** the same for reports of 1.5 inches or more within 30 minutes, for storms with 10,000 people or more within 10 km of their way (a lower limit).

**The fake test:** each moment gets the future of another moment of that day with any size up to 1.00. If 1.00 doesn't stand out against 0.50, the size now says nothing.

**What the card may say.** A number under the same rules as above (300 storms, 30 days, range no wider than 10 points, 5 of 100 or more, halves within 3 points). From 1 to 5 of 100: "Hail can grow fast", without a number. A small share is never told as good news.

Ranges are 95%, from drawing the five-day blocks again (4,000 times). **Two main numbers in all.**
